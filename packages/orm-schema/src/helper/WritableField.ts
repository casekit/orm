import { ModelDefinition } from "../definition/ModelDefinition.js";
import { FieldName } from "./FieldName.js";
import { GeneratedField } from "./GeneratedField.js";

/**
 * The fields of a model that can be given a value in a create, update or
 * upsert: every field except generated columns.
 */
export type WritableField<Model extends ModelDefinition> = Exclude<
    FieldName<Model>,
    GeneratedField<Model>
>;
