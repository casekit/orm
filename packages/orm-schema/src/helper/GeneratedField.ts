import { ModelDefinition } from "../definition/ModelDefinition.js";

/**
 * The fields of a model that are generated columns. These can be read but
 * never written.
 */
export type GeneratedField<Model extends ModelDefinition> = {
    [
        K in keyof Model["fields"]
    ]: Model["fields"][K]["generated"] extends NonNullable<
        Model["fields"][K]["generated"]
    >
        ? K
        : never;
}[keyof Model["fields"]];
