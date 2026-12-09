import { DeepReadonly } from "ts-essentials";

import { FieldType, ModelDefinition, WritableField } from "@casekit/orm-schema";
import { Simplify } from "@casekit/toolbox";

export type UpdateValues<Model extends ModelDefinition> = DeepReadonly<
    Simplify<{
        [K in WritableField<Model>]?: FieldType<Model, K>;
    }>
>;
