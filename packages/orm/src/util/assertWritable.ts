import { NormalizedModelDefinition, getField } from "@casekit/orm-config";

/**
 * Throw if any of the fields is a generated column. The types already keep
 * them out of create, update and upsert values, but untyped callers and
 * middleware can still pass them, and Postgres's own error ("cannot insert
 * a non-DEFAULT value into column") doesn't name the field.
 */
export const assertWritable = (
    model: NormalizedModelDefinition,
    fields: Iterable<string>,
): void => {
    for (const field of fields) {
        if (getField(model, field).generated) {
            throw new Error(
                `Field "${field}" on model "${model.name}" is a generated column, so it can't be given a value`,
            );
        }
    }
};
