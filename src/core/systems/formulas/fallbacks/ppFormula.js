// The fallback PP formula (v2.0.0), used when the API's can't load
// It must stay self-contained, with no imports and one export, because its text runs outside
// any module system, so don't deduplicate it with starRatingFormula.js

export function calculate(scoreData) {
  const notes = (scoreData && scoreData.notes) || [];
  const od = (scoreData && scoreData.overallDifficulty) ?? 5;
  const acc = Math.max(0, Math.min(1, ((scoreData && scoreData.accuracy) || 0) / 100));

  if (!notes.length) return 0;

  const MIN_DT = 0.04; // Seconds, the shortest gap between notes we allow
  const ALPHA = 0.85; // Timing exponent, where higher makes fast notes count for more
  const HALF_LIFE = 0.25; // Seconds, the half-life of the moving average
  const TAIL_FRAC = 0.10; // The top 10% of EMA values
  const PP_PER_UNIT = 10; // Overall scale (like "pp per star")
  const OD_SLOPE = 0.08; // Slope of the linear OD multiplier around 5
  const MAX_LEN_NOTES = 500; // The length bonus stops growing at 500 notes
  const MAX_LEN_BONUS = 1.25; // Up to +25% at the cap
  const RECENCY_NERF = [0.50, 0.30, 0.18, 0.10, 0.06, 0.03]; // By how far back a key was reused, 1 to 6
  const CHORD_TABLE = [1.0, 1.0, 1.5, 1.9, 2.2, 2.4, 2.5]; // By chord size, 0 to 6 or more

  const byTime = {};
  for (let i = 0; i < notes.length; i++) {
    const t = notes[i].startTime;
    if (!byTime[t]) byTime[t] = [];
    byTime[t].push(notes[i]);
  }

  const times = Object.keys(byTime).map(Number).sort((a,b)=>a-b);
  const events = times.map(t => {
    const arr = byTime[t];
    const keySet = {};
    for (let j = 0; j < arr.length; j++) keySet[arr[j].key] = true;
    const keys = Object.keys(keySet);
    return { t, keys, k: keys.length };
  });

  const emaVals = [];
  let ema = 0;
  let lastT = events[0].t;

  const hist = [];
  const keepHist = RECENCY_NERF.length;

  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    const dt = i === 0 ? MIN_DT : Math.max(MIN_DT, e.t - lastT);

    let s = Math.pow(1 / dt, ALPHA);

    const curSet = new Set(e.keys);
    let sumNerf = 0;
    for (let d = 1; d <= RECENCY_NERF.length && d <= hist.length; d++) {
      const prev = hist[hist.length - d];
      let overlap = false;
      for (const k of curSet) {
        if (prev.has(k)) {
          overlap = true;
          break;
        }
      }
      if (overlap) sumNerf += RECENCY_NERF[d - 1];
    }
    const reuseFactor = Math.max(0.20, 1 - sumNerf); // A tiny floor so it stays positive

    const chordFactor = CHORD_TABLE[Math.min(e.k, CHORD_TABLE.length - 1)];

    s *= reuseFactor * chordFactor;

    const decay = Math.pow(0.5, dt / HALF_LIFE);
    ema = ema * decay + s * (1 - decay);
    emaVals.push(ema);

    hist.push(curSet);
    if (hist.length > keepHist) hist.shift();

    lastT = e.t;
  }

  emaVals.sort((a,b)=>b-a);
  const take = Math.max(1, Math.floor(emaVals.length * TAIL_FRAC));
  let sumTop = 0;
  for (let i = 0; i < take; i++) sumTop += emaVals[i];
  const core = sumTop / take;

  const n = notes.length;
  const x = Math.min(n, MAX_LEN_NOTES);
  const lenBonus = 1 + (MAX_LEN_BONUS - 1) * Math.log(1 + x) / Math.log(1 + MAX_LEN_NOTES);

  const odBonus = 1 + OD_SLOPE * (od - 5);

  const accuracyBonus = Math.pow(acc, 5);

  const rawDiff = core * lenBonus;
  const pp = Math.round(rawDiff * PP_PER_UNIT * accuracyBonus * odBonus);

  return pp;
}
