import { describe, expect, test } from "vitest";

import { SQLStatement, sql } from "@casekit/sql";

import { normalizeCheckConstraints } from "./normalizeCheckConstraints.js";
import { populateModels } from "./populateModels.js";

const modelWithChecks = (
    checks: { name: string; expression: SQLStatement }[],
) =>
    populateModels({
        models: {
            review: {
                fields: {
                    id: { type: "serial", primaryKey: true },
                    rating: { type: "smallint" },
                },
                checks,
            },
        },
    })["review"]!;

describe("normalizeCheckConstraints", () => {
    test("returns an empty array when the model has no checks", () => {
        const models = populateModels({
            models: {
                review: {
                    fields: { id: { type: "serial", primaryKey: true } },
                },
            },
        });
        expect(normalizeCheckConstraints(models["review"]!)).toEqual([]);
    });

    test("keeps each check's name and expression", () => {
        const expression = sql`rating BETWEEN 1 AND 10`;
        const result = normalizeCheckConstraints(
            modelWithChecks([{ name: "review_rating_check", expression }]),
        );
        expect(result).toEqual([{ name: "review_rating_check", expression }]);
    });

    test("allows literals in the expression", () => {
        const expression = sql`status <> ${sql.literal("draft")}`;
        const result = normalizeCheckConstraints(
            modelWithChecks([{ name: "review_rating_check", expression }]),
        );
        expect(result[0]!.expression.text).toBe("status <> 'draft'");
    });

    test("throws if a check has no name", () => {
        expect(() =>
            normalizeCheckConstraints(
                modelWithChecks([
                    { name: "", expression: sql`rating BETWEEN 1 AND 10` },
                ]),
            ),
        ).toThrow('Check constraint in model "review" has no name');
    });

    test("throws if a name is longer than 63 bytes", () => {
        // 32 two-byte characters: 32 characters, but 64 bytes
        const name = "é".repeat(32);
        expect(() =>
            normalizeCheckConstraints(
                modelWithChecks([{ name, expression: sql`rating > 0` }]),
            ),
        ).toThrow(/longer than Postgres's 63-byte limit/);
        expect(() =>
            normalizeCheckConstraints(
                modelWithChecks([
                    { name: "a".repeat(63), expression: sql`rating > 0` },
                ]),
            ),
        ).not.toThrow();
    });

    test("throws if two checks share a name", () => {
        expect(() =>
            normalizeCheckConstraints(
                modelWithChecks([
                    {
                        name: "review_rating_check",
                        expression: sql`rating > 0`,
                    },
                    {
                        name: "review_rating_check",
                        expression: sql`rating < 11`,
                    },
                ]),
            ),
        ).toThrow(
            'Duplicate check constraint "review_rating_check" in model "review"',
        );
    });

    test("throws if the expression has parameters", () => {
        expect(() =>
            normalizeCheckConstraints(
                modelWithChecks([
                    {
                        name: "review_rating_check",
                        expression: sql`rating BETWEEN ${1} AND ${10}`,
                    },
                ]),
            ),
        ).toThrow(/has parameters; use sql.literal\(\)/);
    });
});
