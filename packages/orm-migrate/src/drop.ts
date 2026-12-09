import { Orm, sql } from "@casekit/orm";

import { dropMigrationTable } from "#migrations/tracking.js";

/**
 * Drop the tables the config has models for, and the migration history.
 *
 * Only modelled tables are dropped: other tables in the same schemas, and
 * the schemas themselves, are left alone. CASCADE removes foreign keys on
 * other tables that point at a dropped table, but not those tables.
 *
 * The _orm_migrations tracking table is dropped too. Otherwise a following
 * `db migrate` would see every migration as applied and not recreate the
 * tables.
 */
export const drop = async (db: Orm) => {
    await db.transact(async (db) => {
        for (const model of Object.values(db.config.models)) {
            console.log(` - Dropping table ${model.schema}.${model.table}`);
            await db.query`
                DROP TABLE IF EXISTS ${sql.ident(model.schema)}.${sql.ident(model.table)} CASCADE;
            `;
        }
        console.log(" - Dropping migration history");
        await dropMigrationTable(db);
    });
};
