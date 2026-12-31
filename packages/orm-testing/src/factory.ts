import { mapValues, uniq } from "es-toolkit";
import { z } from "zod";

import { NormalizedConfig } from "@casekit/orm-config";
import {
    GeneratedField,
    ModelDefinitions,
    ModelName,
    ModelType,
} from "@casekit/orm-schema";

import { generate } from "./generate.js";

/** A model's row without its generated columns, which factories omit. */
type FactoryRow<Model extends ModelDefinitions[string]> = Omit<
    ModelType<Model>,
    GeneratedField<Model>
>;

export type Factory<Models extends ModelDefinitions> = {
    [M in ModelName<Models>]: (
        overrides?: Partial<FactoryRow<Models[M]>>,
    ) => FactoryRow<Models[M]>;
};

export const makeFactory = <Models extends ModelDefinitions>(
    config: NormalizedConfig,
): Factory<Models> => {
    return mapValues(config.models, (model) => {
        // We never want to generate foreign key values
        // as there's no way for us to know how to generate
        // valid ones. This is up to the user to provide.
        const fkOverrides = Object.fromEntries(
            uniq(model.foreignKeys.flatMap((fk) => fk.fields))
                // Generated columns can't be given a value, even null.
                .filter((field) => !model.fields[field]?.generated)
                .map((fk) => [fk, null]),
        );

        const fields = Object.entries(model.fields)
            // Provided fields are set by middleware, and generated
            // columns can't be written at all.
            .filter(([_, f]) => !f.provided && !f.generated)
            .map(([name, f]) => [
                name,
                f.default
                    ? f.zodSchema.optional()
                    : f.nullable
                      ? f.zodSchema.nullable()
                      : f.zodSchema,
            ]);

        const schema = z.object(Object.fromEntries(fields));
        return (overrides: Record<string, unknown>) => ({
            ...generate(schema),
            ...fkOverrides,
            ...overrides,
        });
    }) as Factory<Models>;
};
