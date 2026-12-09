import { ModelDefinition } from "#definition/ModelDefinition.js";
import { FieldWithDefault } from "./FieldWithDefault.js";
import { NullableField } from "./NullableField.js";
import { ProvidedField } from "./ProvidedField.js";
import { SerialField } from "./SerialField.js";
import { WritableField } from "./WritableField.js";

export type RequiredField<Model extends ModelDefinition> = Exclude<
    WritableField<Model>,
    | NullableField<Model>
    | FieldWithDefault<Model>
    | SerialField<Model>
    | ProvidedField<Model>
>;
