import type pg from "pg";

/**
 * Whether a `connection` value is an existing pool rather than settings.
 *
 * Checked by shape rather than `instanceof pg.Pool`, so a pool created by
 * a different copy of `pg` (e.g. another version elsewhere in the
 * dependency tree) is still recognised. Connection settings are plain
 * data, so they never have these methods; a `pg.Client` (or a client
 * checked out of a pool) has the methods but not the pool counters.
 */
export const isPool = (connection: unknown): connection is pg.Pool =>
    typeof connection === "object" &&
    connection !== null &&
    typeof (connection as Partial<pg.Pool>).connect === "function" &&
    typeof (connection as Partial<pg.Pool>).query === "function" &&
    typeof (connection as Partial<pg.Pool>).end === "function" &&
    typeof (connection as Partial<pg.Pool>).on === "function" &&
    typeof (connection as Partial<pg.Pool>).totalCount === "number" &&
    typeof (connection as Partial<pg.Pool>).idleCount === "number";
