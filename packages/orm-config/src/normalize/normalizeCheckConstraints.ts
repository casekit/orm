import { NormalizedCheckConstraintDefinition } from "#types/NormalizedCheckConstraintDefinition.js";
import { PopulatedModelDefinition } from "#types/PopulatedModelDefinition.js";

export const normalizeCheckConstraints = (
    model: PopulatedModelDefinition,
): NormalizedCheckConstraintDefinition[] => {
    const names = new Set<string>();

    return model.checks.map((check) => {
        if (!check.name) {
            throw new Error(
                `Check constraint in model "${model.name}" has no name`,
            );
        }
        // Postgres truncates longer names, so the name in the database
        // would never match the model's and every generate would drop and
        // re-add the check.
        if (new TextEncoder().encode(check.name).length > 63) {
            throw new Error(
                `Check constraint "${check.name}" in model "${model.name}" has a name longer than Postgres's 63-byte limit`,
            );
        }
        if (names.has(check.name)) {
            throw new Error(
                `Duplicate check constraint "${check.name}" in model "${model.name}"`,
            );
        }
        names.add(check.name);

        // The expression is written into migrations as DDL, which can't
        // take bind parameters, so a value interpolated as ${value} would
        // turn into a dangling $1.
        if (check.expression.values.length > 0) {
            throw new Error(
                `Check constraint "${check.name}" in model "${model.name}" has parameters; use sql.literal() for values in check expressions`,
            );
        }

        return { name: check.name, expression: check.expression };
    });
};
