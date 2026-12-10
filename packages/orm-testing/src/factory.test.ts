import { describe, expect, test } from "vitest";

import { normalizeConfig } from "@casekit/orm-config";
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
});
