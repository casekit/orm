import { describe, expect, test } from "vitest";

import type { Index, IndexColumn, Table } from "@casekit/orm-migrate";

import { indexKeyList, renderIndexes } from "./renderIndexes.js";

const column = (
    name: string | null,
    overrides: Partial<IndexColumn> = {},
): IndexColumn => ({
    column: name,
    definition: name ?? "expr",
    order: "asc",
    nulls: "last",
    opclass: null,
    defaultOpclass: null,
    ...overrides,
});

const index = (overrides: Partial<Index> & { name: string }): Index => ({
    schema: "public",
    table: "activities",
    method: "btree",
    columns: [],
    where: null,
    definition: "",
    include: [],
    valid: true,
    ...overrides,
});

const table = (indexes: Index[]): Table => ({
    schema: "public",
    name: "activities",
    columns: [],
    primaryKey: null,
    foreignKeys: [],
    uniqueConstraints: [],
    indexes,
});

describe("renderIndexes", () => {
    test("renders nothing for a table without indexes", () => {
        expect(renderIndexes(table([]))).toBe("");
    });

    test("leaves out the default name and method", () => {
        expect(
            renderIndexes(
                table([
                    index({
                        name: "activities_actor_id_created_at_idx",
                        columns: [
                            column("actor_id"),
                            column("created_at", {
                                order: "desc",
                                nulls: "first",
                            }),
                        ],
                    }),
                ]),
            ),
        ).toBe(
            '\n    indexes: [\n        { fields: ["actorId", { field: "createdAt", order: "desc" }] }\n    ],',
        );
    });

    test("renders a custom name, method, operator class, null ordering and predicate", () => {
        expect(
            renderIndexes(
                table([
                    index({
                        name: "activities_title_trgm",
                        method: "gin",
                        columns: [
                            column("title", {
                                opclass: "gin_trgm_ops",
                                nulls: "first",
                            }),
                        ],
                        where: "(deleted_at IS NULL)",
                    }),
                ]),
            ),
        ).toContain(
            '{ name: "activities_title_trgm", using: "gin", fields: [{ field: "title", nulls: "first", opclass: "gin_trgm_ops" }], where: sql`deleted_at IS NULL` }',
        );
    });

    test("renders an expression index with its key list", () => {
        expect(
            renderIndexes(
                table([
                    index({
                        name: "activities_lower_title",
                        columns: [column("actor_id"), column(null)],
                        definition:
                            "CREATE INDEX activities_lower_title ON public.activities USING btree (actor_id, lower(title) DESC) INCLUDE (id) WHERE ((kind)::text = 'log'::text)",
                        where: "((kind)::text = 'log'::text)",
                    }),
                ]),
            ),
        ).toContain(
            "{ name: \"activities_lower_title\", expression: sql`actor_id, lower(title) DESC`, where: sql`(kind)::text = 'log'::text` }",
        );
    });

    test("escapes backticks and template placeholders", () => {
        expect(
            renderIndexes(
                table([
                    index({
                        name: "activities_title_idx",
                        columns: [column("title")],
                        where: "(title <> '`${x}`'::text)",
                    }),
                ]),
            ),
        ).toContain("where: sql`title <> '\\`\\${x}\\`'::text`");
    });
});

describe("indexKeyList", () => {
    test("ignores parentheses in quoted names", () => {
        expect(
            indexKeyList(
                index({
                    name: "x USING btree (",
                    definition:
                        'CREATE INDEX "x USING btree (" ON public.t USING btree ("odd)", lower(b))',
                }),
            ),
        ).toBe('"odd)", lower(b)');
    });

    test("throws if there is no key list", () => {
        expect(() =>
            indexKeyList(index({ name: "x", definition: "CREATE INDEX x" })),
        ).toThrow("Can't find the key list");
    });

    test("ignores parentheses inside quotes", () => {
        expect(
            indexKeyList(
                index({
                    name: "x",
                    method: "gin",
                    definition:
                        "CREATE INDEX x ON public.t USING gin (coalesce(a, ')') gin_trgm_ops)",
                }),
            ),
        ).toBe("coalesce(a, ')') gin_trgm_ops");
    });
});
