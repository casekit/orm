import type { SchemaSnapshot } from "./types.js";

/**
 * Restrict the database snapshot to the extensions the config lists.
 *
 * Like tables without models, extensions the config doesn't list are left
 * alone: they may have been created by an init script, another tool or a
 * DBA, and other objects may depend on them. Removing an extension from
 * the config doesn't drop it either; drop it by hand in a migration if you
 * mean to.
 */
export const onlyConfiguredExtensions = (
    current: SchemaSnapshot,
    desired: SchemaSnapshot,
): SchemaSnapshot => {
    // By name only: an extension lives in one schema per database, which
    // need not be the one the config names (or any of the models' schemas).
    const configured = new Set(desired.extensions.map((e) => e.name));

    return {
        ...current,
        extensions: current.extensions.filter((e) => configured.has(e.name)),
    };
};
