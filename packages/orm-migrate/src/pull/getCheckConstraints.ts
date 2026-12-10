import { z } from "zod";

import { sql } from "@casekit/orm";

export const CheckConstraintSchema = z.object({
    schema: z.string(),
    table: z.string(),
    name: z.string(),
    expression: z.string(),
});

export type CheckConstraint = z.infer<typeof CheckConstraintSchema>;

/**
 * CHECK constraints on tables in the given schemas. The expression is
 * Postgres's own deparsed form (pg_get_expr), which usually differs from
 * the text the constraint was created with: Postgres adds parentheses and
 * casts, and rewrites e.g. BETWEEN and IN. Inherited constraints are left
 * out, as they belong to the parent table, including ones a child also
 * declares itself (which can't be dropped from the child either).
 */
export const getCheckConstraints = (schemas: string[]) =>
    sql(CheckConstraintSchema)`
        SELECT
            n.nspname AS "schema",
            cl.relname AS "table",
            c.conname AS "name",
            pg_get_expr(c.conbin, c.conrelid) AS "expression"
        FROM
            pg_constraint c
            JOIN pg_class cl ON cl.oid = c.conrelid
            JOIN pg_namespace n ON n.oid = cl.relnamespace
        WHERE
            c.contype = 'c'
            AND c.conislocal
            AND c.coninhcount = 0
            AND cl.relkind IN ('r', 'p')
            AND n.nspname IN (${schemas})
        ORDER BY
            n.nspname,
            cl.relname,
            c.conname
    `;
