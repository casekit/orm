import { describe, expect, test } from "vitest";

import { onlyModelledTables } from "./onlyModelledTables.js";
import type { SchemaSnapshot, TableSnapshot } from "./types.js";

const table = (
    name: string,
    foreignKeys: TableSnapshot["foreignKeys"] = [],
): TableSnapshot => ({
    schema: "app",
    name,
    columns: [],
    primaryKey: { name: null, columns: [] },
    foreignKeys,
    indexes: [],
    uniqueConstraints: [],
});

const fkTo = (referencesTable: string) => ({
    name: `fk_${referencesTable}`,
    columns: [`${referencesTable}_id`],
    referencesSchema: "app",
    referencesTable,
    referencesColumns: ["id"],
    onDelete: null,
    onUpdate: null,
});

const snapshot = (tables: TableSnapshot[]): SchemaSnapshot => ({
    schemas: ["app"],
    extensions: [],
    tables,
});

describe("onlyModelledTables", () => {
    test("keeps only tables that the config has models for", () => {
        const result = onlyModelledTables(
            snapshot([table("profile"), table("user"), table("session")]),
            snapshot([table("profile")]),
        );

        expect(result.tables.map((t) => t.name)).toEqual(["profile"]);
    });

    test("drops foreign keys that point at tables without models", () => {
        const result = onlyModelledTables(
            snapshot([
                table("team"),
                table("profile", [fkTo("user"), fkTo("team")]),
            ]),
            snapshot([table("team"), table("profile")]),
        );

        const profile = result.tables.find((t) => t.name === "profile")!;
        expect(profile.foreignKeys.map((fk) => fk.name)).toEqual(["fk_team"]);
    });

    test("leaves schemas and extensions as they are", () => {
        const current: SchemaSnapshot = {
            schemas: ["app"],
            extensions: [{ name: "pg_trgm", schema: "app" }],
            tables: [table("user")],
        };

        const result = onlyModelledTables(current, snapshot([]));

        expect(result.schemas).toEqual(["app"]);
        expect(result.extensions).toEqual(current.extensions);
        expect(result.tables).toEqual([]);
    });
});
