import { SQLStatement } from "@casekit/sql";

/**
 * A CHECK constraint on a model's table.
 */
export interface CheckConstraintDefinition {
    /**
     * The constraint's name. Required, because migrations compare check
     * constraints by name: Postgres stores its own rewritten form of the
     * expression, so the expression you write can't be compared with the
     * one in the database. To change a check's expression, give it a new
     * name as well.
     */
    name: string;

    /**
     * The boolean SQL expression to check, using column names, e.g.
     * sql`rating BETWEEN 1 AND 10`. It is written into the migration as-is,
     * so it can't contain parameters: use sql.literal() for values.
     */
    expression: SQLStatement;
}
