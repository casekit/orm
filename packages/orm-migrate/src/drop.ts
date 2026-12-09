import { Orm, sql } from "@casekit/orm";

export const drop = async (db: Orm) => {
    const models = Object.values(db.config.models);
    const schemas = new Set(models.map((model) => model.schema));

    await db.transact(async (db) => {
        for (const schema of schemas.values()) {
            const keep = db.config.unmanaged.filter((t) => t.schema === schema);
            if (keep.length === 0) {
                console.log(` - Dropping schema ${schema}`);
                await db.query`
                    DROP SCHEMA IF EXISTS ${sql.ident(schema)} CASCADE;
                `;
                continue;
            }

            // The schema holds tables we've been told to leave alone, so drop
            // only the models' tables. CASCADE removes foreign keys on
            // unmanaged tables that point at them, but not the tables.
            for (const model of models.filter((m) => m.schema === schema)) {
                console.log(` - Dropping table ${schema}.${model.table}`);
                await db.query`
                    DROP TABLE IF EXISTS ${sql.ident(schema)}.${sql.ident(model.table)} CASCADE;
                `;
            }
        }
    });
};
