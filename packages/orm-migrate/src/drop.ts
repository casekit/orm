import { Orm, sql } from "@casekit/orm";

/**
 * Drop the tables the config has models for.
 *
 * Only modelled tables are dropped: other tables in the same schemas, and
 * the schemas themselves, are left alone. CASCADE removes foreign keys on
 * other tables that point at a dropped table, but not those tables.
 */
export const drop = async (db: Orm) => {
    await db.transact(async (db) => {
        for (const model of Object.values(db.config.models)) {
            console.log(` - Dropping table ${model.schema}.${model.table}`);
            await db.query`
                DROP TABLE IF EXISTS ${sql.ident(model.schema)}.${sql.ident(model.table)} CASCADE;
            `;
        }
    });
};
