import { SQLStatement, sql } from "@casekit/sql";

/**
 * The `GENERATED ALWAYS AS (...)` clause of a column definition.
 *
 * An expression may end in a `--` comment, which would swallow the closing
 * parenthesis, so that goes on its own line if there could be one.
 */
export const generatedColumnSql = (
    expression: SQLStatement,
    stored: boolean,
): SQLStatement => {
    const statement = sql` GENERATED ALWAYS AS (`;
    statement.push(expression);
    if (expression.text.includes("--")) statement.append`\n`;
    statement.append`)`;
    statement.push(new SQLStatement(stored ? " STORED" : " VIRTUAL"));
    return statement;
};
