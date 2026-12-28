import { format } from "sql-formatter";

import { SQLStatement } from "./sql.js";

/**
 * Pretty-print a SQL statement (or SQL text) for reading: in tests,
 * snapshots or debugging output.
 *
 * This lives in its own entry point, `@casekit/sql/pretty`, so that
 * `sql-formatter` and its parser are only bundled by code that actually
 * formats SQL. We don't format automatically, for two reasons:
 * 1. Speed
 * 2. It increases the potential attack surface area
 */
export const pretty = (statement: SQLStatement | string): string =>
    format(typeof statement === "string" ? statement : statement.text, {
        language: "postgresql",
        tabWidth: 4,
    });
