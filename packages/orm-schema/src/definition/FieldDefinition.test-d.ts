import { describe, expectTypeOf, test } from "vitest";
import { z } from "zod";

import type { FieldType } from "#helper/FieldType.js";
import type { FieldDefinition } from "./FieldDefinition.js";
import type { ModelDefinition } from "./ModelDefinition.js";

describe("FieldDefinition", () => {
    test("a built-in type needs no zodSchema", () => {
        expectTypeOf({ type: "text" } as const).toExtend<FieldDefinition>();
        expectTypeOf({
            type: "varchar(50)[]",
        } as const).toExtend<FieldDefinition>();
    });

    test("any other type is accepted with a zodSchema", () => {
        expectTypeOf({
            type: "vector(384)",
            zodSchema: z.array(z.number()),
        } as const).toExtend<FieldDefinition>();
        expectTypeOf({
            type: "my_schema.mood",
            zodSchema: z.enum(["happy", "sad"]),
        } as const).toExtend<FieldDefinition>();
    });

    test("any other type without a zodSchema is rejected", () => {
        expectTypeOf({
            type: "vector(384)",
        } as const).not.toExtend<FieldDefinition>();
        const fields: Record<string, FieldDefinition> = {
            // @ts-expect-error casekit can't parse vector without help
            embedding: { type: "vector(384)" },
        };
        expectTypeOf(fields).toBeObject();
    });

    test("the zodSchema gives a custom type's TypeScript type", () => {
        const model = {
            fields: {
                embedding: {
                    type: "vector(3)",
                    zodSchema: z.array(z.number()),
                },
                handle: { type: "citext", zodSchema: z.string() },
            },
        } as const satisfies ModelDefinition;
        expectTypeOf<FieldType<typeof model, "embedding">>().toEqualTypeOf<
            number[]
        >();
        expectTypeOf<
            FieldType<typeof model, "handle">
        >().toEqualTypeOf<string>();
    });
});
