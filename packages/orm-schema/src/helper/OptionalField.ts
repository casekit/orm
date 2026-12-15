import { ModelDefinition } from "#definition/ModelDefinition.js";
import { RequiredField } from "./RequiredField.js";
import { WritableField } from "./WritableField.js";

export type OptionalField<Model extends ModelDefinition> = Exclude<
    WritableField<Model>,
    RequiredField<Model>
>;
