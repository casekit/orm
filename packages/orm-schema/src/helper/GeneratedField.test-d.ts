import { describe, expectTypeOf, test } from "vitest";

import { sql } from "@casekit/sql";

import type { ModelDefinition } from "../definition/ModelDefinition.js";
import type { GeneratedField } from "./GeneratedField.js";

describe("GeneratedField", () => {
    test("extracts just the generated fields from the model", () => {
        const film = {
            fields: {
                id: { type: "serial" },
                title: { type: "text" },
                searchTitle: { type: "text", generated: sql`lower(title)` },
                titleLength: {
                    type: "integer",
                    generated: {
                        expression: sql`length(title)`,
                        stored: false,
                    },
                },
            },
        } as const satisfies ModelDefinition;

        expectTypeOf<GeneratedField<typeof film>>().toEqualTypeOf<
            "searchTitle" | "titleLength"
        >();
    });

    test("returns never if there are no generated fields", () => {
        const film = {
            fields: {
                id: { type: "serial" },
                title: { type: "text", default: "Untitled" },
            },
        } as const satisfies ModelDefinition;

        expectTypeOf<GeneratedField<typeof film>>().toEqualTypeOf<never>();
    });
});
