import type { SchemaSnapshot } from "./types.js";

/**
 * Restrict the database snapshot to the tables the config has models for.
 *
 * Migrations only manage tables that have a model. Anything else in the
 * models' schemas (another tool's tables, or a table whose model was
 * deleted) is left alone, so it's never altered or dropped; drop it by hand
 * if you mean to. Foreign keys pointing at such tables are left alone too,
 * since a model can't declare them.
 */
export const onlyModelledTables = (
    current: SchemaSnapshot,
    desired: SchemaSnapshot,
): SchemaSnapshot => {
    const modelled = new Set(
        desired.tables.map((t) => `${t.schema}.${t.name}`),
    );

    return {
        ...current,
        tables: current.tables
            .filter((t) => modelled.has(`${t.schema}.${t.name}`))
            .map((t) => ({
                ...t,
                foreignKeys: t.foreignKeys.filter((fk) =>
                    modelled.has(
                        `${fk.referencesSchema}.${fk.referencesTable}`,
                    ),
                ),
            })),
    };
};
