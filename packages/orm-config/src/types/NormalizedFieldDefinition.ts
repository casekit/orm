import { z } from "zod";

import { NormalizedGeneratedColumn } from "./NormalizedGeneratedColumn.js";

export interface NormalizedFieldDefinition {
    name: string;
    column: string;
    type: string;
    zodSchema: z.ZodType;
    nullable: boolean;
    default: unknown;
    provided?: boolean;
    generated: NormalizedGeneratedColumn | null;
}
