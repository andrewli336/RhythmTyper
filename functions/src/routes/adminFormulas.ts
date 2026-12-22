// Formula uploads and the recalc jobs, which run under the recalc lock
// The responses are shaped for what adminDebug reads
import type { Express, Response } from "express";
import { iso } from "../http/iso";
import { route } from "../http/routeWrapper";
import { intParam, type ParamsRequest } from "../http/params";
import { httpError } from "../http/appError";
import { verifyAdmin, clearUserCache, type AuthedRequest } from "../http/auth";
import { generalWritesLimiter, readOnlyLimiter } from "../http/limiters";
import { clearFormulaCache, getFormulaVersions } from "../formulas/formulas";
import { createJob, getJob, listJobs, deleteJob, runJob, withRecalcLock } from "../admin/jobs";
import { runPPRecalc } from "../admin/ppRecalc";
import { runStarRecalc } from "../admin/starRecalc";
import { compileFormula } from "../../../shared/compileFormula";
import {
  formulaExists, setCurrentFormula, upsertFormula, touchLiveFormula, listFormulaRows,
} from "../repos/adminFormulas";

// One recalc job's record and how it runs
interface RecalcJob {
  prefix: string;
  type: string;
  params: object;
  run: (jobId: string) => Promise<unknown>;
  label: string;
  extra?: object | null | "";
}

const TYPE_MAP: Record<string, string | undefined> = { pp: "pp", starRating: "star_rating" };

// Throws on an unknown version, so it's a 400 before any job gets created
async function resolveFormulaVersion(type: string, version: string): Promise<string> {
  const v = version.replace(/^v/, "");
  if (!(await formulaExists(type, v))) throw httpError(400, `Formula ${type} v${v} not found`);
  return v;
}

async function switchFormulaVersion(type: string, v: string): Promise<void> {
  await setCurrentFormula(type, v);
  clearFormulaCache();
}

async function setFormulaVersion(type: string, version: string): Promise<string> {
  const v = await resolveFormulaVersion(type, version);
  await switchFormulaVersion(type, v);
  return v;
}

const RECALC_RUNNING = "Another recalculation is already running";

// Runs a job under the recalc lock, or 409s if another recalc has it
async function startRecalcJob(req: AuthedRequest, res: Response, { prefix, type, params, run, label, extra }: RecalcJob): Promise<void> {
  const jobId = `${prefix}_${Date.now()}`;
  await createJob(jobId, type, req.auth.uid, params);
  const started = await runJob(jobId, () => run(jobId));
  if (!started) throw httpError(409, { error: RECALC_RUNNING, jobId });
  res.json({
    success: true,
    ...extra,
    jobId,
    message: `${label} started — poll adminDebug.checkJobStatus('${jobId}')`,
  });
}

function registerAdminFormulaRoutes(app: Express): void {
  app.post("/admin/updateFormula", generalWritesLimiter, verifyAdmin, route<AuthedRequest>(null, async (req, res) => {
    const { type, version, code, description } = req.body as {
      type?: string; version?: string; code?: string; description?: string | null;
    };
    if (!type || !version || !code) {
      throw httpError(400, "type, version and code are required");
    }
    const pgType = Object.hasOwn(TYPE_MAP, type) ? TYPE_MAP[type] : undefined;
    if (!pgType) throw httpError(400, "type must be 'pp' or 'starRating'");
    try {
      compileFormula(code, type === "pp" ? "PP" : "Star rating");
    } catch (e) {
      throw httpError(400, `Formula code is invalid: ${(e as Error).message}`);
    }
    const v = version.replace(/^v/, "");
    // Under the recalc lock, or an overwrite during a recalc would store pp from old code
    const { locked } = await withRecalcLock(async () => {
      await upsertFormula(pgType, v, code, description || null, req.auth.uid);
      // Overwriting the live version bumps formula_current.updated_at (touchLiveFormula)
      if (await touchLiveFormula(pgType, v)) clearFormulaCache();
    });
    if (!locked) throw httpError(409, RECALC_RUNNING);
    res.json({ success: true, message: `Formula ${type} v${v} saved`, formulaId: `${type}_v${v.replace(/\./g, "_")}` });
  }));

  // These three answer any other failure, an unknown version included, with a 400
  const ANY_FAILURE_IS_400 = { status: 400 };

  app.post("/admin/setFormulaVersions", generalWritesLimiter, verifyAdmin, route(null, async (req, res) => {
    const { pp, starRating } = req.body as { pp?: string; starRating?: string };
    if (!pp && !starRating) throw httpError(400, "pp or starRating version required");
    const out: { success: boolean; pp?: string; starRating?: string } = { success: true };
    // Switching mid-recalc would split the job's rows across two versions
    const { locked } = await withRecalcLock(async () => {
      if (pp) out.pp = await setFormulaVersion("pp", pp);
      if (starRating) out.starRating = await setFormulaVersion("star_rating", starRating);
    });
    if (!locked) throw httpError(409, RECALC_RUNNING);
    res.json(out);
  }, ANY_FAILURE_IS_400));

  app.get("/admin/listFormulas", readOnlyLimiter, verifyAdmin, route(null, async (req, res) => {
    const [formulaRows, current] = await Promise.all([
      listFormulaRows(),
      getFormulaVersions(),
    ]);
    res.json({
      success: true,
      current: { pp: current.pp?.version || null, starRating: current.star_rating?.version || null },
      formulas: formulaRows.map((r) => ({
        type: r.type === "star_rating" ? "starRating" : r.type,
        version: r.version,
        name: r.name,
        description: r.description,
        createdAt: iso(r.created_at),
        active: (r.type === "pp" ? current.pp?.version : current.star_rating?.version) === r.version,
      })),
    });
  }));

  // The switch happens inside the job, so a 409 never leaves a new formula live without a recalc
  const startPPJob = (req: AuthedRequest, res: Response, version: string | null) => startRecalcJob(req, res, {
    prefix: "admin_pp_recalc", type: "pp_recalculation",
    params: { version: version || "current" },
    run: async (jobId) => {
      if (version) await switchFormulaVersion("pp", version);
      await runPPRecalc(jobId, version);
    },
    label: "PP recalculation",
    extra: version && { version },
  });

  app.post("/admin/recalculatePP", generalWritesLimiter, verifyAdmin,
    route<AuthedRequest>(null, (req, res) => startPPJob(req, res, null)));

  // Redoes accuracy, grade and then pp from the stored counts, for when ACCURACY_WEIGHTS changes
  app.post("/admin/recalculateAccuracy", generalWritesLimiter, verifyAdmin,
    route<AuthedRequest>(null, (req, res) => startRecalcJob(req, res, {
      prefix: "admin_accuracy_recalc", type: "accuracy_recalculation",
      params: { version: "current" },
      run: (jobId) => runPPRecalc(jobId, null, { reaccuracy: true }),
      label: "Accuracy + PP recalculation",
    })));

  app.post("/admin/setPPFormulaAndRecalculate", generalWritesLimiter, verifyAdmin, route<AuthedRequest>(null, async (req, res) => {
    const { version } = req.body as { version?: string };
    if (!version) throw httpError(400, "version required");
    await startPPJob(req, res, await resolveFormulaVersion("pp", version));
  }, ANY_FAILURE_IS_400));

  // `thenPP` runs pp in the same job, since a second job couldn't get the lock
  // pp has to come after the stars, because it might read them
  const starHandler = async (req: AuthedRequest, res: Response, version: string | null) => {
    const v = version && await resolveFormulaVersion("star_rating", version);
    const thenPP = (req.body as { thenPP?: unknown } | undefined)?.thenPP === true;
    await startRecalcJob(req, res, {
      prefix: "admin_star_recalc", type: "star_recalculation",
      params: { version: version || "current", thenPP },
      run: async (jobId) => {
        if (v) await switchFormulaVersion("star_rating", v);
        await runStarRecalc(jobId);
        if (thenPP) await runPPRecalc(jobId, null);
      },
      label: "Star recalculation",
      extra: v && { version: v },
    });
  };

  app.post("/admin/recalculateStarRatings", generalWritesLimiter, verifyAdmin,
    route<AuthedRequest>(null, (req, res) => starHandler(req, res, null)));

  app.post("/admin/setStarFormulaAndRecalculate", generalWritesLimiter, verifyAdmin, route<AuthedRequest>(null, async (req, res) => {
    const { version } = req.body as { version?: string };
    if (!version) throw httpError(400, "version required");
    await starHandler(req, res, version);
  }, ANY_FAILURE_IS_400));

  app.post("/clearCache", generalWritesLimiter, verifyAdmin, (req, res) => {
    clearFormulaCache();
    clearUserCache();
    res.json({ success: true, message: "Caches cleared" });
  });

  app.get("/admin/jobs/:jobId", readOnlyLimiter, verifyAdmin, route<ParamsRequest>(null, async (req, res) => {
    const job = await getJob(req.params.jobId);
    if (!job) throw httpError(404, "Job not found");
    res.json(job);
  }));

  app.get("/admin/listJobs", readOnlyLimiter, verifyAdmin, route(null, async (req, res) => {
    const query = req.query as Record<string, string | undefined>;
    const jobs = await listJobs(query.type, intParam(query.limit, 10, 100));
    res.json({ success: true, jobs });
  }));

  app.delete("/admin/deleteJob/:jobId", generalWritesLimiter, verifyAdmin, route<ParamsRequest>(null, async (req, res) => {
    const job = await deleteJob(req.params.jobId);
    if (!job) throw httpError(404, "Job not found");
    res.json({ success: true, job });
  }));
}

export { registerAdminFormulaRoutes };
