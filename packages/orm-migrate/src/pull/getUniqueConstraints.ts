import { z } from "zod";

import { sql } from "@casekit/orm";

export const UniqueConstraintSchema = z.object({
    schema: z.string(),
    table: z.string(),
    name: z.string(),
    columns: z.array(z.string()),
    definition: z.string(),
    nullsNotDistinct: z.boolean(),
});

export type UniqueConstraint = z.infer<typeof UniqueConstraintSchema>;

/**
 * Unique indexes in the given schemas, excluding those that back a primary
 * key or exclusion constraint.
 *
 * Built on pg_index rather than the pg_indexes view: the view calls
 * pg_get_indexdef() for every index in the database before the schema
 * filter applies, so an index dropped concurrently anywhere else (another
 * migration, another test) failed the whole query with "could not open
 * relation with OID …". Here the catalogs are filtered by schema first, and
 * pg_get_indexdef() only runs on the rows returned.
 */
export const getUniqueConstraints = (schemas: string[]) =>
    sql(UniqueConstraintSchema)`
        SELECT
            ns.nspname AS "schema",
            tbl.relname AS "table",
            idx.relname AS "name",
            cols.columns AS "columns",
            pg_get_indexdef(ix.indexrelid) AS "definition",
            COALESCE(ix.indnullsnotdistinct, false) AS "nullsNotDistinct"
        FROM
            pg_index ix
            JOIN pg_class idx ON idx.oid = ix.indexrelid
            JOIN pg_class tbl ON tbl.oid = ix.indrelid
            JOIN pg_namespace ns ON ns.oid = idx.relnamespace
            CROSS JOIN LATERAL (
                SELECT ARRAY(
                    SELECT a.attname::text
                    FROM unnest(ix.indkey) WITH ORDINALITY AS k(attnum, n)
                    JOIN pg_attribute a ON a.attrelid = ix.indrelid
                        AND a.attnum = k.attnum
                    ORDER BY k.n
                ) AS columns
            ) cols
        WHERE
            ns.nspname IN (${schemas})
            AND ix.indisunique
            -- Expression-only indexes (e.g. on lower(email)) have no plain
            -- columns and can't be modelled, so leave them alone.
            AND cardinality(cols.columns) > 0
            AND NOT EXISTS (
                SELECT 1
                FROM pg_constraint c
                WHERE c.conindid = ix.indexrelid
                    AND c.contype IN ('p', 'x')
            )
        ORDER BY
            ns.nspname,
            tbl.relname,
            idx.relname
    `;
