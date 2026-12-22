import { z } from "zod";

import { sql } from "@casekit/orm";

export const TableNameSchema = z.object({
    schema: z.string(),
    name: z.string(),
});

/**
 * The tables in the given schemas that really have no columns, which
 * getColumns therefore says nothing about.
 *
 * getColumns also leaves out columns the current user has no privileges on.
 * A table whose columns are all hidden that way isn't returned here: treating
 * it as empty could lead to a migration that drops its columns.
 */
export const getTablesWithoutColumns = (schemas: string[]) =>
    sql(TableNameSchema)`
        SELECT
            n.nspname AS "schema",
            cl.relname AS "name"
        FROM
            pg_class cl
            JOIN pg_namespace n ON n.oid = cl.relnamespace
        WHERE
            cl.relkind IN ('r', 'p')
            AND n.nspname IN (${schemas})
            AND NOT EXISTS (
                SELECT 1
                FROM pg_attribute a
                WHERE a.attrelid = cl.oid
                    AND a.attnum > 0
                    AND NOT a.attisdropped
            )
        ORDER BY
            n.nspname,
            cl.relname
    `;
