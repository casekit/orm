import { snakeCase } from "es-toolkit";
import { describe, expect, test } from "vitest";

import { normalizeConfig } from "./normalizeConfig.js";

describe("normalizeUnmanaged", () => {
    const models = {
        film: {
            fields: { id: { type: "uuid", primaryKey: true } },
        },
    } as const;

    test("defaults to no unmanaged tables", () => {
        expect(normalizeConfig({ models }).unmanaged).toEqual([]);
    });

    test("puts unqualified names in the config's default schema", () => {
        const config = normalizeConfig({
            schema: "app",
            models,
            unmanaged: ["session"],
        });
        expect(config.unmanaged).toEqual([{ schema: "app", table: "session" }]);
    });

    test("puts unqualified names in public when no schema is configured", () => {
        const config = normalizeConfig({ models, unmanaged: ["session"] });
        expect(config.unmanaged).toEqual([
            { schema: "public", table: "session" },
        ]);
    });

    test("accepts schema-qualified names", () => {
        const config = normalizeConfig({
            schema: "app",
            models,
            unmanaged: ["public.user", "auth.session"],
        });
        expect(config.unmanaged).toEqual([
            { schema: "public", table: "user" },
            { schema: "auth", table: "session" },
        ]);
    });

    test("does not apply naming functions to unmanaged names", () => {
        const config = normalizeConfig({
            models,
            naming: { table: snakeCase },
            unmanaged: ["twoFactor"],
        });
        expect(config.unmanaged).toEqual([
            { schema: "public", table: "twoFactor" },
        ]);
    });

    test.each(["a.b.c", "", ".user", "public."])(
        "rejects the malformed name %j",
        (entry) => {
            expect(() =>
                normalizeConfig({ models, unmanaged: [entry] }),
            ).toThrow(/Invalid unmanaged table/);
        },
    );

    test("rejects a model whose table is listed as unmanaged", () => {
        expect(() =>
            normalizeConfig({ models, unmanaged: ["public.film"] }),
        ).toThrow(
            'Model "film" uses table "public"."film", which is listed as unmanaged',
        );
    });

    test("compares against the model's table name after naming functions", () => {
        expect(() =>
            normalizeConfig({
                models: {
                    filmStat: {
                        fields: { id: { type: "uuid", primaryKey: true } },
                    },
                },
                naming: { table: snakeCase },
                unmanaged: ["film_stat"],
            }),
        ).toThrow(/Model "filmStat" uses table "public"."film_stat"/);
    });
});
