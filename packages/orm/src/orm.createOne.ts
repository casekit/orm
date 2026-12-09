import { NormalizedConfig } from "@casekit/orm-config";
import { ModelDefinitions } from "@casekit/orm-schema";

import { buildCreate } from "./builders/buildCreate.js";
import { Connection } from "./connection.js";
import { CreateFailedError } from "./errors.js";
import { createToSql } from "./sql/createToSql.js";
import { CreateOneParams } from "./types/CreateOneParams.js";
import { Middleware } from "./types/Middleware.js";
import { rowToObject } from "./util/rowToObject.js";

export const createOne = async (
    config: NormalizedConfig,
    conn: Connection,
    middleware: Middleware[],
    modelName: string,
    { values, ...query }: CreateOneParams<ModelDefinitions, string>,
): Promise<Record<string, unknown> | number | null> => {
    const builder = buildCreate(config, middleware, modelName, {
        ...query,
        values: [values],
    });
    const statement = createToSql(builder);

    config.logger.info("Executing createOne", {
        sql: statement.pretty,
        values: statement.values,
    });

    const tx = await conn.startTransaction();
    try {
        const result = await tx.query(statement);

        // An upsert can legitimately touch no row: DO NOTHING skips the
        // conflicting row, and a DO UPDATE ... WHERE that is false skips
        // the update.
        const mayAffectNoRows =
            query.onConflict?.do === "nothing" ||
            (query.onConflict?.do === "update" && !!query.onConflict.where);

        if (!result.rowCount && !mayAffectNoRows) {
            throw new CreateFailedError("createOne failed to create a row", {
                modelName,
            });
        }

        await tx.commit();

        if (query.returning) {
            return result.rowCount === 0
                ? null
                : rowToObject(result.rows[0]!, builder.returning);
        } else {
            return result.rowCount;
        }
    } catch (e) {
        await tx.rollback();
        throw e;
    }
};
