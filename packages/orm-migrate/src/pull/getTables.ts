import { z } from "zod";

import { sql } from "@casekit/orm";

export const TableNameSchema = z.object({
    schema: z.string(),
    name: z.string(),
});

/**
 * The tables in the given schemas, including any that have no columns.
 */
export const getTables = (schemas: string[]) =>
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
        ORDER BY
            n.nspname,
            cl.relname
    `;
