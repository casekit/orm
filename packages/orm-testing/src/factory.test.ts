import { describe, expect, expectTypeOf, test } from "vitest";

import { normalizeConfig } from "@casekit/orm-config";
import { ModelDefinition } from "@casekit/orm-schema";
import { sql } from "@casekit/sql";

import { makeFactory } from "./factory.js";

describe("makeFactory", () => {
    const config = normalizeConfig({
        models: {
            country: {
                fields: { code: { type: "text", primaryKey: true } },
            },
            film: {
                fields: {
                    id: { type: "serial", primaryKey: true },
                    title: { type: "text" },
                    searchTitle: { type: "text", generated: sql`lower(title)` },
                    countryCode: {
                        type: "text",
                        generated: sql`'gb'`,
                        references: { model: "country", field: "code" },
                    },
                },
            },
        },
    });

    test("leaves generated fields out, including foreign keys", () => {
        const film = makeFactory(config)["film"]!();
        expect(Object.keys(film).sort()).toEqual(["id", "title"]);
    });

    test("its types leave generated fields out too", () => {
        const film = {
            fields: {
                id: { type: "serial", primaryKey: true },
                title: { type: "text" },
                searchTitle: { type: "text", generated: sql`lower(title)` },
            },
        } as const satisfies ModelDefinition;
        const factory = makeFactory<{ film: typeof film }>(
            normalizeConfig({ models: { film } }),
        );

        expectTypeOf<keyof ReturnType<typeof factory.film>>().toEqualTypeOf<
            "id" | "title"
        >();
        // @ts-expect-error generated fields can't be overridden
        factory.film({ searchTitle: "x" });
    });
});
