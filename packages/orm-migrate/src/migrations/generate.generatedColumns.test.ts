import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ModelDefinition, SQLStatement, orm, sql } from "@casekit/orm";

import { push } from "#push.js";
import { generate } from "./generate.js";

const schema = "migrate-generate-generated-test";

const film = (searchTitle: ModelDefinition["fields"][string]) =>
    ({
        fields: {
            id: { type: "serial", primaryKey: true },
            title: { type: "text" },
            year: { type: "integer" },
            // Postgres prints this back as "(year + 1)"
            nextYear: {
                column: "next_year",
                type: "integer",
                generated: sql`year + 1`,
            },
            searchTitle,
        },
    }) satisfies ModelDefinition;

const withDb = async <T>(
    searchTitle: ModelDefinition["fields"][string],
    fn: (db: ReturnType<typeof orm>) => Promise<T>,
) => {
    const db = orm({ schema, models: { film: film(searchTitle) } });
    await db.connect();
    try {
        return await fn(db);
    } finally {
        await db.close();
    }
};

const stored = {
    column: "search_title",
    type: "text",
    unique: true,
    generated: sql`lower(title)`,
} as const;

describe("generate with generated columns", () => {
    beforeEach(async () => {
        vi.spyOn(console, "log").mockImplementation(() => undefined);
        await withDb(stored, async (db) => {
            await db.query`DROP SCHEMA IF EXISTS "migrate-generate-generated-test" CASCADE;`;
            await push(db);
            await db.query`INSERT INTO "migrate-generate-generated-test"."film" (title, year) VALUES ('Brief Encounter', 1945)`;
        });
    });

    afterEach(async () => {
        await withDb(stored, async (db) => {
            await db.query`DROP SCHEMA IF EXISTS "migrate-generate-generated-test" CASCADE;`;
        });
        vi.restoreAllMocks();
    });

    test("push creates the columns, and generate then sees no changes", async () => {
        await withDb(stored, async (db) => {
            const [row] =
                await db.query`SELECT next_year, search_title FROM "migrate-generate-generated-test"."film"`;
            expect(row).toEqual({
                next_year: 1946,
                search_title: "brief encounter",
            });
            expect(await generate(db)).toBeNull();
        });
    });

    test("a changed expression recreates the column and its unique constraint", async () => {
        const changed = { ...stored, generated: sql`upper(title)` };
        await withDb(changed, async (db) => {
            const result = await generate(db);
            expect(result?.operations.map((op) => op.type)).toEqual([
                "recreateColumn",
                "addUniqueConstraint",
            ]);
            expect(result?.warnings.map((w) => w.level)).toContain("unsafe");

            await db.query(new SQLStatement(result!.sql));

            const [row] =
                await db.query`SELECT search_title FROM "migrate-generate-generated-test"."film"`;
            expect(row).toEqual({ search_title: "BRIEF ENCOUNTER" });
            expect(await generate(db)).toBeNull();
        });
    });

    test("a stored generated column becoming plain keeps its data", async () => {
        const plain = {
            column: "search_title",
            type: "text",
            unique: true,
        } as const;
        await withDb(plain, async (db) => {
            const result = await generate(db);
            expect(result?.sql.trim()).toBe(
                'ALTER TABLE "migrate-generate-generated-test"."film" ALTER COLUMN "search_title" DROP EXPRESSION;',
            );
            expect(result?.warnings).toEqual([]);

            await db.query(new SQLStatement(result!.sql));

            const [row] =
                await db.query`SELECT search_title FROM "migrate-generate-generated-test"."film"`;
            expect(row).toEqual({ search_title: "brief encounter" });
            expect(await generate(db)).toBeNull();
        });
    });
});
