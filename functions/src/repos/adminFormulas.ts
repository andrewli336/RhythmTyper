// Formula table queries, and clearing the loaders' cache is up to the caller
import { pool, type Queryable } from "../db/pool";

interface FormulaListRow {
  type: string;
  version: string;
  name: string | null;
  description: string | null;
  created_at: Date;
  deleted: boolean;
}

async function formulaExists(type: string, v: string, client: Queryable = pool): Promise<boolean> {
  const exists = await client.query(
    `SELECT 1 FROM formulas WHERE type = $1 AND version = $2 AND deleted_at IS NULL`,
    [type, v]);
  return exists.rowCount! > 0;
}

async function setCurrentFormula(type: string, v: string, client: Queryable = pool): Promise<void> {
  await client.query(
    `INSERT INTO formula_current (type, version, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (type) DO UPDATE SET version = EXCLUDED.version, updated_at = now()`,
    [type, v]);
}

async function upsertFormula(
  pgType: string, v: string, code: string, description: string | null, updatedBy: string, client: Queryable = pool,
): Promise<void> {
  await client.query(
    `INSERT INTO formulas (type, version, code, description, is_active, updated_by)
         VALUES ($1, $2, $3, $4, false, $5)
         ON CONFLICT (type, version) DO UPDATE
           SET code = EXCLUDED.code, description = EXCLUDED.description,
               updated_by = EXCLUDED.updated_by, deleted_at = NULL`,
    [pgType, v, code, description, updatedBy]);
}

// Bumps formula_current.updated_at, which tells the loaders to reload
// Returns whether the version is live, though stored pp only changes after a recalc
async function touchLiveFormula(pgType: string, v: string, client: Queryable = pool): Promise<boolean> {
  const live = await client.query(
    `UPDATE formula_current SET updated_at = now() WHERE type = $1 AND version = $2`,
    [pgType, v]);
  return live.rowCount! > 0;
}

async function listFormulaRows(client: Queryable = pool): Promise<FormulaListRow[]> {
  const { rows } = await client.query<FormulaListRow>(`SELECT type, version, name, description, created_at, deleted_at IS NOT NULL AS deleted
                  FROM formulas ORDER BY type, version`);
  return rows;
}

export {
  formulaExists, setCurrentFormula, upsertFormula, touchLiveFormula, listFormulaRows,
};
