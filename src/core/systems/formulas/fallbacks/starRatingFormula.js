// The fallback star rating formula (v2.0.0), used when the API's can't load
// It must stay self-contained, with no imports and one export, because its text runs outside
// any module system

export function calculate(data) {
  const rawNotes = (data && data.notes) || [];
  if (!rawNotes.length) return 0;

  // ----- Tunables (written inline, tweak them if you need to) -----
  const MIN_DT = 0.04; // Seconds, the shortest gap between notes we allow
  const ALPHA = 0.85; // Timing exponent, where higher makes short gaps count for more
  const HALF_LIFE = 0.25; // Seconds, the half-life of the moving average
  const TAIL_FRAC = 0.10; // Use the top 10% of EMA samples
  const MAX_LEN_NOTES = 500; // The length bonus stops growing here
  const MAX_LEN_BONUS = 1.25; // +25% at the cap
  const RECENCY_NERF = [0.50, 0.30, 0.18, 0.10, 0.06, 0.03]; // By how far back a key was reused, 1 to 6
  const CHORD_TABLE = [1.0, 1.0, 1.5, 1.9, 2.2, 2.4, 2.5]; // By chord size, 0 to 6 or more
  const STAR_SCALE = 1.0; // Overall scale, so typical maps end up around 4–6★

  // ----- 1) Build a list of events (a tap is 1 event, a hold is a start and an end) -----
  const byTime = Object.create(null);
  for (let i = 0; i < rawNotes.length; i++) {
    const n = rawNotes[i];
    const type = n.type || 'tap';

    {
      const t = n.startTime;
      if (t != null) {
        (byTime[t] ||= []).push({
          key: String(n.key || ''),
          kind: type === 'hold' ? 'holdStart' : 'tap'
        });
      }
    }

    if (type === 'hold' && n.endTime != null && n.endTime > n.startTime) {
      const te = n.endTime;
      (byTime[te] ||= []).push({
        key: String(n.key || ''),
        kind: 'holdEnd'
      });
    }
  }

  const times = Object.keys(byTime).map(Number).sort((a,b)=>a-b);
  if (!times.length) return 0;

  // Squash them into one event per timestamp with its unique keys (chords)
  const events = times.map(t => {
    const arr = byTime[t];
    const keySet = Object.create(null);
    for (let j = 0; j < arr.length; j++) keySet[arr[j].key] = 1;
    const keys = Object.keys(keySet); // The unique keys at this timestamp
    return { t, keys, k: keys.length };
  });

  // ----- 2) Build the EMA over the events (base strain → recency nerf → chord bonus → EMA) -----
  const emaVals = [];
  let ema = 0;
  let lastT = events[0].t;

  // Recency history: the last D sets of keys (most recent at the end)
  const hist = [];
  const keepHist = RECENCY_NERF.length;

  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    const dt = i === 0 ? MIN_DT : Math.max(MIN_DT, e.t - lastT);

    // The base timing strain
    let s = Math.pow(1 / dt, ALPHA);

    // Nerf for reusing recent keys, counted once per distance if anything overlaps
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
    const reuseFactor = Math.max(0.20, 1 - sumNerf);

    const chordFactor = CHORD_TABLE[Math.min(e.k, CHORD_TABLE.length - 1)];

    s *= reuseFactor * chordFactor;

    // Update the EMA with half-life decay: decay = 0.5^(dt / HALF_LIFE)
    const decay = Math.pow(0.5, dt / HALF_LIFE);
    ema = ema * decay + s * (1 - decay);
    emaVals.push(ema);

    hist.push(curSet);
    if (hist.length > keepHist) hist.shift();

    lastT = e.t;
  }

  // ----- 3) Combine using the top 10% of EMA values (so breaks don't drag it down) -----
  emaVals.sort((a,b)=>b-a);
  const take = Math.max(1, Math.floor(emaVals.length * TAIL_FRAC));
  let sumTop = 0;
  for (let i = 0; i < take; i++) sumTop += emaVals[i];
  const core = sumTop / take;

  // ----- 4) A smooth length bonus on judgments (log, stops growing at 500 notes) -----
  // Event entries (starts + ends) stand in for judgments, roughly taps + 2*holds
  const totalEvents = events.length;
  const x = Math.min(totalEvents, MAX_LEN_NOTES);
  const lenBonus = 1 + (MAX_LEN_BONUS - 1) * Math.log(1 + x) / Math.log(1 + MAX_LEN_NOTES);

  // ----- 5) The final stars (the map only: no accuracy, no OD, no hard cap) -----
  const raw = core * lenBonus;
  const stars = Math.max(0, Math.round(raw * STAR_SCALE * 100) / 100);

  return stars;
}
