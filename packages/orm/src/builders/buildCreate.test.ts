import { describe, expect, test } from "vitest";

import { SQLStatement, sql } from "@casekit/sql";

import { createTestDB } from "../tests/util/db.js";
import { buildCreate } from "./buildCreate.js";

describe("buildCreate", () => {
    const { db } = createTestDB();

    test("should build a create query", () => {
        const result = buildCreate(db.config, [], "user", {
            values: [{ id: 1, name: "John Doe", email: "john@example.com" }],
        });

        expect(result).toEqual({
            table: {
                schema: "orm",
                name: "user",
                alias: "a",
                model: "user",
            },
            columns: ["id", "name", "email"],
            values: [[1, "John Doe", "john@example.com"]],
            returning: [],
            onConflict: undefined,
        });
    });

    test("should throw an error if model is not found", () => {
        expect(() =>
            buildCreate(db.config, [], "NonExistentModel", {
                values: [
                    { id: 1, name: "John Doe", email: "john@example.com" },
                ],
            }),
        ).toThrow('Model "NonExistentModel" not found');
    });

    test("should handle returning fields", () => {
        const result = buildCreate(db.config, [], "user", {
            values: [{ id: 1, name: "John Doe", email: "john@example.com" }],
            returning: ["id", "name"],
        });

        expect(result.returning).toEqual([
            { name: "id", alias: "a_0", path: ["id"] },
            { name: "name", alias: "a_1", path: ["name"] },
        ]);
    });

    test("should handle onConflict", () => {
        const result = buildCreate(db.config, [], "user", {
            values: [{ id: 1, name: "John Doe", email: "john@example.com" }],
            onConflict: { do: "nothing" },
        });

        expect(result.onConflict).toEqual({ do: "nothing", target: null });
    });

    test("maps onConflict target fields to columns", () => {
        const result = buildCreate(db.config, [], "user", {
            values: [{ id: 1, name: "John Doe", email: "john@example.com" }],
            onConflict: { do: "nothing", target: ["email"] },
        });

        expect(result.onConflict).toEqual({ do: "nothing", target: ["email"] });
    });

    test("treats an empty do-nothing target as no target", () => {
        const result = buildCreate(db.config, [], "user", {
            values: [{ id: 1, name: "John Doe", email: "john@example.com" }],
            onConflict: { do: "nothing", target: [] },
        });

        expect(result.onConflict).toEqual({ do: "nothing", target: null });
    });

    test("turns a list of fields to set into excluded.<column>", () => {
        const result = buildCreate(db.config, [], "user", {
            values: [{ id: 1, name: "John Doe", email: "john@example.com" }],
            onConflict: { do: "update", target: ["id"], set: ["name"] },
        });

        expect(result.onConflict?.do).toBe("update");
        const set =
            result.onConflict?.do === "update" ? result.onConflict.set : [];
        expect(
            set.map(([column, value]) => [
                column,
                (value as SQLStatement).text,
            ]),
        ).toEqual([["name", 'excluded."name"']]);
    });

    test("applies set middleware to the update half", () => {
        const result = buildCreate(
            db.config,
            [
                {
                    set: (_config, _model, set) => ({
                        ...set,
                        email: "x@example.com",
                    }),
                },
            ],
            "user",
            {
                values: [
                    { id: 1, name: "John Doe", email: "john@example.com" },
                ],
                onConflict: { do: "update", target: ["id"], set: ["name"] },
            },
        );

        const set =
            result.onConflict?.do === "update" ? result.onConflict.set : [];
        expect(set.map(([column]) => column)).toEqual(["name", "email"]);
    });

    test("ANDs where middleware into the update's where clause", () => {
        const result = buildCreate(
            db.config,
            [
                {
                    where: (_config, _model, where) => ({
                        ...where,
                        deletedAt: null,
                    }),
                },
            ],
            "user",
            {
                values: [
                    { id: 1, name: "John Doe", email: "john@example.com" },
                ],
                onConflict: {
                    do: "update",
                    target: ["id"],
                    set: ["name"],
                    where: ({ existing }) =>
                        sql`${existing["role"]} = ${"user"}`,
                },
            },
        );

        const where =
            result.onConflict?.do === "update" ? result.onConflict.where : null;
        expect(where?.text).toBe(
            '("a"."role" = $1) AND ("a"."deleted_at" IS NULL)',
        );
        expect(where?.values).toEqual(["user"]);
    });

    test("uses where middleware alone when no where is given", () => {
        const result = buildCreate(
            db.config,
            [
                {
                    where: (_config, _model, where) => ({
                        ...where,
                        deletedAt: null,
                    }),
                },
            ],
            "user",
            {
                values: [
                    { id: 1, name: "John Doe", email: "john@example.com" },
                ],
                onConflict: { do: "update", target: ["id"], set: ["name"] },
            },
        );

        const where =
            result.onConflict?.do === "update" ? result.onConflict.where : null;
        expect(where?.text).toBe('("a"."deleted_at" IS NULL)');
    });

    test("rejects an update with no target or nothing to set", () => {
        expect(() =>
            buildCreate(db.config, [], "user", {
                values: [
                    { id: 1, name: "John Doe", email: "john@example.com" },
                ],
                onConflict: { do: "update", target: [], set: ["name"] },
            }),
        ).toThrow(/needs a target/);
        expect(() =>
            buildCreate(db.config, [], "user", {
                values: [
                    { id: 1, name: "John Doe", email: "john@example.com" },
                ],
                onConflict: { do: "update", target: ["id"], set: [] },
            }),
        ).toThrow(/at least one field/);
    });
});
