// The `judgments` shape on the wire, where a NULL catch count means a play from before
// catches, so its key is left out, never sent as 0

import type { Judgments } from "../../../shared/types";

// CATCH_KEYS are optional: a play from before catches doesn't have them
const CORE_KEYS = ["perfect", "good", "ok", "miss"] as const;
const CATCH_KEYS = ["caught", "catch_miss"] as const;
const JUDGMENT_KEYS = [...CORE_KEYS, ...CATCH_KEYS] as const;

const CORE_COLUMNS = ["perfect_count", "good_count", "ok_count", "miss_count"] as const;
const CATCH_COLUMNS = ["caught_count", "catch_miss_count"] as const;
const JUDGMENT_COLUMNS = [...CORE_COLUMNS, ...CATCH_COLUMNS] as const;

type JudgmentColumn = typeof JUDGMENT_COLUMNS[number];

// Null when a LEFT JOIN found nothing, and catch columns null on a play from before catches
export type JudgmentRow = Record<JudgmentColumn, number | null>;

// Every query whose rows go to judgmentsOf MUST select this
// `a` is the table alias, like "s."
const judgmentColumns = (a = ""): string => JUDGMENT_COLUMNS.map((c) => a + c).join(", ");

// Throws without judgmentColumns(), because a missing column reads as undefined and
// JSON would quietly drop `caught: undefined`
function judgmentsOf(row: object): Judgments | null {
  for (const c of JUDGMENT_COLUMNS) {
    if (!(c in row)) {
      throw new Error(
        `judgmentsOf: row has no '${c}'. The SELECT must include judgmentColumns().`);
    }
  }
  const r = row as JudgmentRow;
  if (r.perfect_count === null) return null; // The LEFT JOIN found no match
  return {
    perfect: r.perfect_count,
    good: r.good_count!,
    ok: r.ok_count!,
    miss: r.miss_count!,
    ...(r.caught_count !== null && {
      caught: r.caught_count, catch_miss: r.catch_miss_count }),
  };
}

export {
  judgmentColumns, judgmentsOf, CORE_KEYS, CATCH_KEYS, JUDGMENT_KEYS,
};
