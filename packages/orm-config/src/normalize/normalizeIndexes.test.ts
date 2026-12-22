import { snakeCase } from "es-toolkit";
import { describe, expect, test } from "vitest";

import { ModelDefinition } from "@casekit/orm-schema";
import { sql } from "@casekit/sql";

import { normalizeIndexes } from "./normalizeIndexes.js";
import { populateModels } from "./populateModels.js";

const fields = {
    id: { type: "uuid", primaryKey: true },
    actorId: { type: "uuid" },
    createdAt: { type: "timestamptz" },
    title: { type: "text" },
} satisfies ModelDefinition["fields"];

const normalize = (indexes: ModelDefinition["indexes"]) => {
    const models = populateModels({
        naming: { column: snakeCase },
        models: { activity: { table: "activities", fields, indexes } },
    });
    return normalizeIndexes(models["activity"]!);
};

describe("normalizeIndexes", () => {
    test("returns no indexes when none are defined", () => {
        expect(normalize(undefined)).toEqual([]);
    });

    test("normalizes a multi-column index with a sort order", () => {
        expect(
            normalize([
                { fields: ["actorId", { field: "createdAt", order: "desc" }] },
            ]),
        ).toEqual([
            {
                name: "activities_actor_id_created_at_idx",
                method: "btree",
                columns: [
                    {
                        column: "actor_id",
                        order: "asc",
                        nulls: "last",
                        opclass: null,
                    },
                    {
                        column: "created_at",
                        order: "desc",
                        nulls: "first",
                        opclass: null,
                    },
                ],
                expression: null,
                where: null,
            },
        ]);
    });

    test("keeps an explicit name, method, opclass and where clause", () => {
        const where = sql`deleted_at IS NULL`;
        expect(
            normalize([
                {
                    name: "activities_title_trgm",
                    using: "GIN",
                    fields: [{ field: "title", opclass: "gin_trgm_ops" }],
                    where,
                },
            ]),
        ).toEqual([
            {
                name: "activities_title_trgm",
                method: "gin",
                columns: [
                    {
                        column: "title",
                        order: "asc",
                        nulls: "last",
                        opclass: "gin_trgm_ops",
                    },
                ],
                expression: null,
                where,
            },
        ]);
    });

    test("lower-cases the operator class, as Postgres does", () => {
        expect(
            normalize([
                {
                    fields: [
                        { field: "title", opclass: "Public.GIN_TRGM_OPS" },
                    ],
                },
            ])[0]!.columns[0]!.opclass,
        ).toBe("public.gin_trgm_ops");
    });

    test("ignores operator class names that Postgres swaps for the default", () => {
        const [index] = normalize([
            { fields: [{ field: "createdAt", opclass: "Timestamp_Ops" }] },
        ]);
        expect(index!.columns[0]!.opclass).toBeNull();
    });

    test("treats an empty where clause as none", () => {
        const [index] = normalize([{ fields: ["title"], where: sql` ` }]);
        expect(index!.where).toBeNull();
    });

    test("normalizes an expression index", () => {
        const expression = sql`lower(title)`;
        expect(
            normalize([{ name: "activities_lower_title", expression }]),
        ).toEqual([
            {
                name: "activities_lower_title",
                method: "btree",
                columns: [],
                expression,
                where: null,
            },
        ]);
    });

    test("requires a name for an expression index", () => {
        expect(() =>
            normalize([
                // @ts-expect-error name is required for expression indexes
                { expression: sql`lower(title)` },
            ]),
        ).toThrow(/expression index on model "activity" has no name/);
    });

    test("rejects an index with both fields and an expression", () => {
        expect(() =>
            normalize([
                // @ts-expect-error fields and expression are exclusive
                {
                    name: "both",
                    fields: ["title"],
                    expression: sql`lower(title)`,
                },
            ]),
        ).toThrow(/has both fields and an expression/);
    });

    test("rejects an index with no fields", () => {
        expect(() => normalize([{ fields: [] }])).toThrow(
            /has no fields or expression/,
        );
    });

    test("keeps null ordering for a btree index", () => {
        expect(
            normalize([{ fields: [{ field: "title", nulls: "first" }] }])[0]!
                .columns[0]!.nulls,
        ).toBe("first");
    });

    test("rejects order and nulls for methods other than btree", () => {
        expect(() =>
            normalize([
                { using: "gin", fields: [{ field: "title", order: "desc" }] },
            ]),
        ).toThrow(/only btree indexes support/);
        expect(() =>
            normalize([
                { using: "hnsw", fields: [{ field: "title", nulls: "last" }] },
            ]),
        ).toThrow(/only btree indexes support/);
    });

    test("rejects an unknown field", () => {
        expect(() => normalize([{ fields: ["nope"] }])).toThrow(
            /Field "nope" not found/,
        );
    });

    test("rejects a name Postgres would truncate", () => {
        expect(() =>
            normalize([{ name: "x".repeat(64), fields: ["title"] }]),
        ).toThrow(/longer than 63 bytes/);
    });

    test("rejects a method or operator class Postgres would truncate", () => {
        const longest = "a".repeat(63);
        const tooLong = "a".repeat(64);
        const withOpclass = (opclass: string) =>
            normalize([{ fields: [{ field: "title", opclass }] }]);

        expect(() => withOpclass(`${longest}.${longest}`)).not.toThrow();
        expect(() => withOpclass(tooLong)).toThrow(/longer than 63 bytes/);
        expect(() => withOpclass(`${tooLong}.ops`)).toThrow(
            /longer than 63 bytes/,
        );
        expect(() =>
            normalize([{ using: longest, fields: ["title"] }]),
        ).not.toThrow();
        expect(() =>
            normalize([{ using: tooLong, fields: ["title"] }]),
        ).toThrow(/longer than 63 bytes/);
    });

    test("rejects an empty name or expression", () => {
        expect(() => normalize([{ name: "", fields: ["title"] }])).toThrow(
            /empty name/,
        );
        expect(() =>
            normalize([{ name: "activities_empty", expression: sql` ` }]),
        ).toThrow('The expression of index "activities_empty"');
    });

    test("rejects duplicate names", () => {
        expect(() =>
            normalize([{ fields: ["title"] }, { fields: ["title"] }]),
        ).toThrow(/Duplicate index name "activities_title_idx"/);
    });

    test("rejects an invalid method or operator class", () => {
        expect(() =>
            normalize([{ fields: ["title"], using: "gin; drop table x" }]),
        ).toThrow(/Invalid index method/);
        expect(() =>
            normalize([
                { fields: [{ field: "title", opclass: "ops); drop table x" }] },
            ]),
        ).toThrow(/Invalid operator class/);
    });

    test("rejects parameters in the expression or where clause", () => {
        expect(() =>
            normalize([
                { name: "lowered", expression: sql`lower(${"title"})` },
            ]),
        ).toThrow(/expression of index "lowered" .* has parameters/);
        expect(() =>
            normalize([{ fields: ["title"], where: sql`title <> ${"x"}` }]),
        ).toThrow(
            /where clause of index "activities_title_idx" .* has parameters/,
        );
    });
});
