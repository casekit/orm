import { identity, mapValues } from "es-toolkit";

import { Config } from "@casekit/orm-schema";

import { NormalizedConfig } from "#types/NormalizedConfig.js";
import { defaultLogger } from "./defaultLogger.js";
import { normalizeModel } from "./normalizeModel.js";
import { normalizeUnmanaged } from "./normalizeUnmanaged.js";
import { populateModels } from "./populateModels.js";

export const normalizeConfig = (config: Config): NormalizedConfig => {
    const populated = populateModels(config);
    const schema = config.schema ?? "public";
    const models = mapValues(populated, (model) =>
        normalizeModel(populated, model),
    );
    return {
        ...config,
        schema,
        models,
        operators: config.operators ?? { where: {} },
        extensions: config.extensions ?? [],
        unmanaged: normalizeUnmanaged(config.unmanaged ?? [], schema, models),
        connection: config.connection ?? null,
        pool: config.pool ?? true,
        logger: config.logger ?? defaultLogger,
        naming: {
            column: config.naming?.column ?? identity,
            table: config.naming?.table ?? identity,
        },
    };
};
