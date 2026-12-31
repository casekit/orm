import { identity, mapValues } from "es-toolkit";

import { Config } from "@casekit/orm-schema";

import { isPool } from "#isPool.js";
import { NormalizedConfig } from "#types/NormalizedConfig.js";
import { defaultLogger } from "./defaultLogger.js";
import { normalizeModel } from "./normalizeModel.js";
import { populateModels } from "./populateModels.js";

export const normalizeConfig = (config: Config): NormalizedConfig => {
    if (isPool(config.connection) && config.pool === false) {
        throw new Error(
            "Config has an existing pg.Pool as `connection` but `pool: false`. Remove `pool: false` to use the pool, or pass connection settings instead.",
        );
    }
    const models = populateModels(config);
    return {
        ...config,
        schema: config.schema ?? "public",
        models: mapValues(models, (model) => normalizeModel(models, model)),
        operators: config.operators ?? { where: {} },
        extensions: (config.extensions ?? []).map((ext) =>
            typeof ext === "string"
                ? { name: ext, schema: null }
                : { name: ext.name, schema: ext.schema ?? null },
        ),
        connection: config.connection ?? null,
        pool: config.pool ?? true,
        logger: config.logger ?? defaultLogger,
        naming: {
            column: config.naming?.column ?? identity,
            table: config.naming?.table ?? identity,
        },
    };
};
