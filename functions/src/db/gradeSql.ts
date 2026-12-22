// A grade's position in the shared GRADE_ORDER (0 = SS), so min() over it gives the best grade
import { GRADE_ORDER } from "../../../shared/scoring/grades";

function gradeRankSql(column: string): string {
  return `CASE ${column} ${GRADE_ORDER.map((g, i) => `WHEN '${g}' THEN ${i}`).join(" ")} END`;
}

export { gradeRankSql };
