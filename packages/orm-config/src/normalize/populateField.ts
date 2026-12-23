import { Config, FieldDefinition } from "@casekit/orm-schema";
import { SQLStatement } from "@casekit/sql";

import { NormalizedGeneratedColumn } from "#types/NormalizedGeneratedColumn.js";
import { PopulatedFieldDefinition } from "#types/PopulatedFieldDefinition.js";
import { defaultZodSchema } from "./defaultZodSchema.js";

const populateGenerated = (
    definition: FieldDefinition,
    name: string,
): NormalizedGeneratedColumn | null => {
    const generated = definition.generated;
    if (generated === undefined || generated === null) return null;

    // Postgres rejects a column that has both, so fail early with a
    // message that names the field rather than at migration time.
    if (definition.default !== undefined && definition.default !== null) {
        throw new Error(
            `Field "${name}" is generated, so it can't also have a default`,
        );
    }

    const normalized =
        generated instanceof SQLStatement
            ? { expression: generated, stored: true }
            : {
                  expression: generated.expression,
                  stored: generated.stored ?? true,
              };

    // DDL can't take bind parameters, so an interpolated value would end
    // up as a bare "$1" in the migration.
    if (normalized.expression.values.length > 0) {
        throw new Error(
            `The generated expression for field "${name}" interpolates values, which DDL can't use. Write constants into the SQL, or use sql.literal() for strings.`,
        );
    }

    return normalized;
};

export const populateField = (
    config: Config,
    definition: FieldDefinition,
    name: string,
): PopulatedFieldDefinition => {
    return {
        name,
        column: definition.column ?? config.naming?.column?.(name) ?? name,
        type: definition.type,
        zodSchema: definition.zodSchema ?? defaultZodSchema(definition.type),
        default: definition.default ?? null,
        references: definition.references ?? null,
        nullable: definition.nullable ?? false,
        unique: definition.unique ?? false,
        provided: definition.provided ?? false,
        primaryKey: definition.primaryKey ?? false,
        generated: populateGenerated(definition, name),
    };
};
