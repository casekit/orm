import { z } from "zod";

import { sql } from "@casekit/orm";

export const IndexColumnSchema = z.object({
    /**
     * The column name, or null if this key is an expression or has options
     * that a field can't express (see getIndexes).
     */
    column: z.string().nullable(),
    /** The column or expression as Postgres writes it in the definition. */
    definition: z.string(),
    order: z.enum(["asc", "desc"]),
    nulls: z.enum(["first", "last"]),
    /**
     * The operator class, or null if it's the default for the column type.
     * It includes the schema only if that isn't on the search path.
     */
    opclass: z.string().nullable(),
    /** The operator class if it's the default for the column type, or null. */
    defaultOpclass: z.string().nullable(),
});

export const IndexSchema = z.object({
    schema: z.string(),
    table: z.string(),
    name: z.string(),
    method: z.string(),
    columns: z.array(IndexColumnSchema),
    /** The names of any INCLUDE columns. */
    include: z.array(z.string()),
    where: z.string().nullable(),
    definition: z.string(),
    /** False if a CREATE INDEX CONCURRENTLY failed and left the index unusable. */
    valid: z.boolean(),
});

export type IndexColumn = z.infer<typeof IndexColumnSchema>;
export type Index = z.infer<typeof IndexSchema>;

/**
 * Non-unique indexes in the given schemas, excluding those that back an
 * exclusion constraint. Unique indexes are pulled by getUniqueConstraints.
 * Indexes attached to a partitioned table's index are left out too, as they
 * belong to that index and can't be dropped separately.
 *
 * Built on pg_index rather than the pg_indexes view, which calls
 * pg_get_indexdef() for every index in the database before the schema
 * filter applies, and so fails if another session drops an index in
 * between. Here pg_get_indexdef() only runs on the rows returned.
 *
 * `columns` has only the key columns, not INCLUDE columns. indoption bit 0 is
 * DESC and bit 1 is NULLS FIRST. A key that a field can't express, because
 * it has its own collation, operator class parameters or an operator class
 * that needs quoting, is returned like an expression, so db pull renders it
 * with its full key list.
 *
 * opcdefault only says that an operator class is the default for its own
 * input type. A column of another type that it accepts can have a different
 * default (text_ops on a citext column, say), so is_default looks for one
 * that Postgres would choose first: the class for the column's exact type,
 * ignoring domains, or else for the preferred type in its category.
 */
export const getIndexes = (schemas: string[]) =>
    sql(IndexSchema)`
        SELECT
            ns.nspname AS "schema",
            tbl.relname AS "table",
            idx.relname AS "name",
            am.amname AS "method",
            cols.columns AS "columns",
            ARRAY(
                SELECT a.attname::text
                FROM unnest(ix.indkey::int2[]) WITH ORDINALITY AS k(attnum, n)
                JOIN pg_attribute a ON a.attrelid = ix.indrelid
                    AND a.attnum = k.attnum
                WHERE k.n > ix.indnkeyatts
                ORDER BY k.n
            ) AS "include",
            pg_get_expr(ix.indpred, ix.indrelid) AS "where",
            pg_get_indexdef(ix.indexrelid) AS "definition",
            ix.indisvalid AS "valid"
        FROM
            pg_index ix
            JOIN pg_class idx ON idx.oid = ix.indexrelid
            JOIN pg_class tbl ON tbl.oid = ix.indrelid
            JOIN pg_namespace ns ON ns.oid = idx.relnamespace
            JOIN pg_am am ON am.oid = idx.relam
            CROSS JOIN LATERAL (
                SELECT COALESCE(
                    json_agg(
                        json_build_object(
                            'column', CASE
                                WHEN k.coll <> 0 AND k.coll <> a.attcollation THEN NULL
                                WHEN key.attoptions IS NOT NULL THEN NULL
                                WHEN quote_ident(opc.opcname) <> opc.opcname THEN NULL
                                WHEN NOT dflt.is_default
                                    AND NOT pg_opclass_is_visible(opc.oid)
                                    AND quote_ident(opcns.nspname) <> opcns.nspname THEN NULL
                                ELSE a.attname
                            END,
                            'definition', pg_get_indexdef(ix.indexrelid, k.n::int, true),
                            'order', CASE WHEN k.option & 1 = 1 THEN 'desc' ELSE 'asc' END,
                            'nulls', CASE WHEN k.option & 2 = 2 THEN 'first' ELSE 'last' END,
                            'opclass', CASE
                                WHEN dflt.is_default THEN NULL
                                WHEN pg_opclass_is_visible(opc.oid) THEN opc.opcname
                                ELSE opcns.nspname || '.' || opc.opcname
                            END,
                            'defaultOpclass', CASE WHEN dflt.is_default THEN opc.opcname ELSE NULL END
                        )
                        ORDER BY k.n
                    ),
                    '[]'::json
                ) AS columns
                FROM unnest(
                    ix.indkey::int2[],
                    ix.indclass::oid[],
                    ix.indoption::int2[],
                    ix.indcollation::oid[]
                ) WITH ORDINALITY AS k(attnum, opclass, option, coll, n)
                JOIN pg_opclass opc ON opc.oid = k.opclass
                JOIN pg_namespace opcns ON opcns.oid = opc.opcnamespace
                JOIN pg_attribute key ON key.attrelid = ix.indexrelid
                    AND key.attnum = k.n
                LEFT JOIN pg_attribute a ON a.attrelid = ix.indrelid
                    AND a.attnum = k.attnum
                    AND k.attnum <> 0
                CROSS JOIN LATERAL (
                    SELECT opc.opcdefault AND NOT EXISTS (
                        WITH RECURSIVE base AS (
                            SELECT t.oid, t.typtype, t.typbasetype, t.typcategory
                            FROM pg_type t
                            WHERE t.oid = a.atttypid
                            UNION ALL
                            SELECT t.oid, t.typtype, t.typbasetype, t.typcategory
                            FROM pg_type t
                            JOIN base ON base.typtype = 'd'
                                AND t.oid = base.typbasetype
                        )
                        SELECT 1
                        FROM base
                        JOIN pg_opclass better ON better.opcmethod = opc.opcmethod
                            AND better.opcdefault
                            AND better.oid <> opc.oid
                        JOIN pg_type bettertype ON bettertype.oid = better.opcintype
                        JOIN pg_type opctype ON opctype.oid = opc.opcintype
                        WHERE base.typtype <> 'd'
                            AND opc.opcintype <> base.oid
                            AND (
                                better.opcintype = base.oid
                                OR (
                                    bettertype.typispreferred
                                    AND bettertype.typcategory = base.typcategory
                                    AND NOT opctype.typispreferred
                                    AND EXISTS (
                                        SELECT 1
                                        FROM pg_cast
                                        WHERE castsource = base.oid
                                            AND casttarget = better.opcintype
                                            AND castmethod = 'b'
                                            AND castcontext = 'i'
                                    )
                                )
                            )
                    ) AS is_default
                ) dflt
                WHERE k.n <= ix.indnkeyatts
            ) cols
        WHERE
            ns.nspname IN (${schemas})
            AND tbl.relkind IN ('r', 'p', 'm')
            AND NOT ix.indisunique
            AND NOT idx.relispartition
            AND NOT EXISTS (
                SELECT 1
                FROM pg_constraint c
                WHERE c.conindid = ix.indexrelid
                    AND c.contype IN ('p', 'u', 'x')
            )
        ORDER BY
            ns.nspname,
            tbl.relname,
            idx.relname
    `;
