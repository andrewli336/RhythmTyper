// Formula rows for the client's calculator
// The server's own cached loaders are in formulas/
import { pool, type Queryable } from "../db/pool";

async function currentFormulaVersion(type: string, client: Queryable = pool): Promise<{ version: string } | null> {
  const cur = await client.query<{ version: string }>(
    `SELECT version FROM formula_current WHERE type = $1`, [type]);
  return cur.rows[0] || null;
}

async function formulaByVersion(type: string, version: string, client: Queryable = pool): Promise<{ version: string; code: string } | null> {
  const { rows } = await client.query<{ version: string; code: string }>(
    `SELECT version, code FROM formulas
       WHERE type = $1 AND version = $2 AND deleted_at IS NULL`, [type, version]);
  return rows[0] || null;
}

export { currentFormulaVersion, formulaByVersion };
