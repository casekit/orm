import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ModelDefinition, SQLStatement, orm, sql } from "@casekit/orm";

import { push } from "#push.js";
import { type PotentialRename, applyRenames } from "./diff/detectRenames.js";
import { operationsToSql } from "./diff/operationToSql.js";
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
                "dropColumn",
                "addColumn",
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

    describe("ordering", () => {
        const table = '"migrate-generate-generated-test"."film"';
        const migrate = async (
            fields: ModelDefinition["fields"],
            renames: PotentialRename[] = [],
        ) => {
            const db = orm({ schema, models: { film: { fields } } });
            await db.connect();
            try {
                const { operations } = (await generate(db))!;
                const ops = applyRenames(operations, renames);
                await db.query(
                    new SQLStatement(operationsToSql(ops).join("\n")),
                );
                expect(await generate(db)).toBeNull();
                const [row] = await db.query(
                    new SQLStatement(`SELECT * FROM ${table}`),
                );
                return row;
            } finally {
                await db.close();
            }
        };
        const { id, title, year, nextYear } = film(stored).fields;

        test("drops a generated column before the column it uses", async () => {
            expect(await migrate({ id, title })).toEqual({
                id: 1,
                title: "Brief Encounter",
            });
        });

        test("recreates a generated column around a type change to the column it uses", async () => {
            const row = await migrate({
                id,
                title: { type: "varchar(50)" },
                year,
                nextYear,
                searchTitle: {
                    ...stored,
                    generated: sql`upper((title)::text)`,
                },
            });
            expect(row).toMatchObject({ search_title: "BRIEF ENCOUNTER" });
        });

        test("makes a generated column plain before a type change to the column it used", async () => {
            const { generated: _, ...plain } = stored;
            const row = await migrate({
                id,
                title: { type: "varchar(50)" },
                year,
                nextYear,
                searchTitle: plain,
            });
            expect(row).toMatchObject({ search_title: "brief encounter" });
        });

        test("makes a generated column plain before recreating the column it used", async () => {
            const { generated: _, ...plain } = stored;
            const row = await migrate({
                id,
                title: { type: "text", generated: sql`upper(search_title)` },
                year,
                nextYear,
                searchTitle: plain,
            });
            expect(row).toMatchObject({
                title: "BRIEF ENCOUNTER",
                search_title: "brief encounter",
            });
        });

        test("drops a generated primary key column", async () => {
            const withKey = {
                id: { type: "serial" },
                key: {
                    type: "integer",
                    primaryKey: true,
                    generated: sql`id + 1`,
                },
            } as const;
            await migrate(withKey);
            expect(await migrate({ id })).toEqual({ id: 1 });
        });

        test("renames a column before adding a generated column that uses the new name", async () => {
            const row = await migrate(
                {
                    id,
                    headline: { type: "text" },
                    year,
                    nextYear,
                    searchTitle: { ...stored, generated: sql`upper(headline)` },
                },
                [
                    {
                        schema,
                        table: "film",
                        dropColumn: "title",
                        addColumn: "headline",
                        type: "text",
                        nullable: false,
                        default: null,
                    },
                ],
            );
            expect(row).toMatchObject({
                headline: "Brief Encounter",
                search_title: "BRIEF ENCOUNTER",
            });
        });
    });

    test("virtual generated columns are pushed, pulled and migrated", async (ctx) => {
        const lower = {
            column: "search_title",
            type: "text",
            generated: { expression: sql`lower(title)`, stored: false },
        } as const;
        const upper = {
            ...lower,
            generated: { expression: sql`upper(title)`, stored: false },
        };
        const { unique: _, ...storedLower } = stored;
        const plain = {
            column: "search_title",
            type: "text",
            nullable: true,
        } as const;

        const isSupported = await withDb(stored, async (db) => {
            const [version] = await db.query<{
                num: number;
            }>`SELECT current_setting('server_version_num')::int AS num`;
            return version!.num >= 180000;
        });
        // Virtual generated columns are new in PostgreSQL 18
        if (!isSupported) return ctx.skip();

        await withDb(lower, async (db) => {
            await db.query`DROP SCHEMA "migrate-generate-generated-test" CASCADE;`;
            await push(db);
            expect(await generate(db)).toBeNull();
            await db.query`INSERT INTO "migrate-generate-generated-test"."film" (title, year) VALUES ('Brief Encounter', 1945)`;
        });

        for (const [field, value] of [
            [upper, "BRIEF ENCOUNTER"],
            [storedLower, "brief encounter"],
            [upper, "BRIEF ENCOUNTER"],
            // There's no stored data to keep
            [plain, null],
        ] as const) {
            await withDb(field, async (db) => {
                const result = await generate(db);
                expect(result?.operations.map((op) => op.type)).toEqual([
                    "dropColumn",
                    "addColumn",
                ]);
                await db.query(new SQLStatement(result!.sql));
                const [row] =
                    await db.query`SELECT search_title FROM "migrate-generate-generated-test"."film"`;
                expect(row).toEqual({ search_title: value });
                expect(await generate(db)).toBeNull();
            });
        }
    });

    test("push accepts an expression ending in a comment", async () => {
        const commented = { ...stored, generated: sql`lower(title) -- search` };
        await withDb(commented, async (db) => {
            await db.query`DROP SCHEMA "migrate-generate-generated-test" CASCADE;`;
            await push(db);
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
