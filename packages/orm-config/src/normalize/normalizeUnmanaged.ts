import { NormalizedTableName } from "#types/NormalizedConfig.js";
import { NormalizedModelDefinition } from "#types/NormalizedModelDefinition.js";

/**
 * Parse the `unmanaged` config option into schema-qualified table names,
 * and check that no model is mapped to a table it says to leave alone.
 */
export const normalizeUnmanaged = (
    unmanaged: readonly string[],
    defaultSchema: string,
    models: Record<string, NormalizedModelDefinition>,
): NormalizedTableName[] => {
    const tables = unmanaged.map((entry) => {
        const parts = entry.split(".");
        if (parts.length > 2 || parts.some((part) => part === "")) {
            throw new Error(
                `Invalid unmanaged table "${entry}": expected "table" or "schema.table"`,
            );
        }
        return parts.length === 2
            ? { schema: parts[0]!, table: parts[1]! }
            : { schema: defaultSchema, table: parts[0]! };
    });

    for (const [name, model] of Object.entries(models)) {
        if (
            tables.some(
                (t) => t.schema === model.schema && t.table === model.table,
            )
        ) {
            throw new Error(
                `Model "${name}" uses table "${model.schema}"."${model.table}", which is listed as unmanaged`,
            );
        }
    }

    return tables;
};
