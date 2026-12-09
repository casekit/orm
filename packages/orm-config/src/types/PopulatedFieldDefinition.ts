import { FieldDefinition } from "@casekit/orm-schema";

import { NormalizedGeneratedColumn } from "./NormalizedGeneratedColumn.js";

export type PopulatedFieldDefinition = Omit<
    Required<FieldDefinition>,
    "generated"
> & {
    name: string;
    generated: NormalizedGeneratedColumn | null;
};
