import { SQLStatement, sql } from "@casekit/orm";

/**
 * `CONSTRAINT "name" CHECK (expression)`, for CREATE TABLE and
 * ALTER TABLE ... ADD.
 */
export const checkConstraintSql = (
    name: string,
    expression: SQLStatement,
): SQLStatement => {
    const statement = sql`CONSTRAINT ${sql.ident(name)} CHECK (`;
    statement.push(expression);
    // If the expression ends in a line comment, a closing parenthesis on the
    // same line would be part of the comment.
    if (expression.text.includes("--")) statement.append`\n`;
    statement.append`)`;
    return statement;
};
