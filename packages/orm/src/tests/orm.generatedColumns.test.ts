import { snakeCase } from "es-toolkit";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { ModelDefinition } from "@casekit/orm-schema";
import { makeFactory } from "@casekit/orm-testing";
import { sql } from "@casekit/sql";

import { Orm, orm } from "#orm.js";
import { mockLogger } from "./util/logger.js";

const film = {
    table: "generated_film",
    fields: {
        id: { type: "serial", primaryKey: true },
        title: { type: "text", unique: true },
        year: { type: "integer" },
        searchTitle: { type: "text", generated: sql`lower(title)` },
    },
} as const satisfies ModelDefinition;

const config = {
    schema: "orm",
    models: { film },
    naming: { column: snakeCase },
    logger: mockLogger(),
};

// The table is created inside each test's rolled-back transaction, so
// these tests don't need a fixture model of their own.
const withFilms = (
    db: Orm<typeof config>,
    fn: (db: Orm<typeof config>) => Promise<void>,
) =>
    db.transact(
        async (tx) => {
            await tx.query(sql`
                CREATE TABLE orm.generated_film (
                    id serial PRIMARY KEY,
                    title text NOT NULL UNIQUE,
                    year integer NOT NULL,
                    search_title text GENERATED ALWAYS AS (lower(title)) STORED
                )
            `);
            await fn(tx);
        },
        { rollback: true },
    );

describe("generated columns", () => {
    const db = orm(config);

    beforeAll(async () => {
        await db.connect();
    });

    afterAll(async () => {
        await db.close();
    });

    test("createOne leaves the generated column out and can return it", async () => {
        await withFilms(db, async (db) => {
            const created = await db.createOne("film", {
                values: { title: "Brief Encounter", year: 1945 },
                returning: ["id", "searchTitle"],
            });
            expect(created.searchTitle).toBe("brief encounter");
        });
    });

    test("generated columns can be selected and filtered on", async () => {
        await withFilms(db, async (db) => {
            await db.createMany("film", {
                values: [
                    { title: "Brief Encounter", year: 1945 },
                    { title: "The Third Man", year: 1949 },
                ],
            });
            const found = await db.findOne("film", {
                select: ["title", "searchTitle"],
                where: { searchTitle: "the third man" },
            });
            expect(found).toEqual({
                title: "The Third Man",
                searchTitle: "the third man",
            });
        });
    });

    test("updates recompute the generated column", async () => {
        await withFilms(db, async (db) => {
            const { id } = await db.createOne("film", {
                values: { title: "Brief Encounter", year: 1945 },
                returning: ["id"],
            });
            const updated = await db.updateOne("film", {
                set: { title: "BRIEF ENCOUNTER" },
                where: { id },
                returning: ["searchTitle"],
            });
            expect(updated.searchTitle).toBe("brief encounter");
        });
    });

    test("upserts can return generated columns", async () => {
        await withFilms(db, async (db) => {
            await db.createOne("film", {
                values: { title: "Brief Encounter", year: 1944 },
            });
            const upserted = await db.createOne("film", {
                values: { title: "Brief Encounter", year: 1945 },
                onConflict: { do: "update", target: ["title"], set: ["year"] },
                returning: ["year", "searchTitle"],
            });
            expect(upserted).toEqual({
                year: 1945,
                searchTitle: "brief encounter",
            });
        });
    });

    test("upserts can use a generated column as the conflict target", async () => {
        await withFilms(db, async (db) => {
            await db.query(
                sql`CREATE UNIQUE INDEX ON orm.generated_film (search_title)`,
            );
            await db.createOne("film", {
                values: { title: "Brief Encounter", year: 1944 },
            });
            const updated = await db.createOne("film", {
                values: { title: "BRIEF ENCOUNTER", year: 1945 },
                onConflict: {
                    do: "update",
                    target: ["searchTitle"],
                    set: ["title", "year"],
                },
                returning: ["title", "year", "searchTitle"],
            });
            expect(updated).toEqual({
                title: "BRIEF ENCOUNTER",
                year: 1945,
                searchTitle: "brief encounter",
            });

            await db.createOne("film", {
                values: { title: "brief encounter", year: 2000 },
                onConflict: { do: "nothing", target: ["searchTitle"] },
            });
            expect(
                await db.findMany("film", { select: ["title", "year"] }),
            ).toEqual([{ title: "BRIEF ENCOUNTER", year: 1945 }]);
        });
    });

    test("virtual generated columns can be written around, read and filtered on", async (ctx) => {
        await db.transact(
            async (db) => {
                const [version] = await db.query<{
                    num: number;
                }>`SELECT current_setting('server_version_num')::int AS num`;
                // Virtual generated columns are new in PostgreSQL 18
                if (version!.num < 180000) return ctx.skip();
                await db.query(sql`
                    CREATE TABLE orm.generated_film (
                        id serial PRIMARY KEY,
                        title text NOT NULL UNIQUE,
                        year integer NOT NULL,
                        search_title text GENERATED ALWAYS AS (lower(title)) VIRTUAL
                    )
                `);
                const created = await db.createOne("film", {
                    values: { title: "Brief Encounter", year: 1945 },
                    returning: ["id", "searchTitle"],
                });
                expect(created.searchTitle).toBe("brief encounter");

                const updated = await db.updateOne("film", {
                    set: { title: "The Third Man" },
                    where: { id: created.id },
                    returning: ["searchTitle"],
                });
                expect(updated.searchTitle).toBe("the third man");

                const found = await db.findOne("film", {
                    select: ["title"],
                    where: { searchTitle: "the third man" },
                });
                expect(found.title).toBe("The Third Man");
            },
            { rollback: true },
        );
    });

    test("createOne refuses a value for a generated column", async () => {
        await withFilms(db, async (db) => {
            await expect(
                db.createOne("film", {
                    // CreateValues leaves searchTitle out, but createOne
                    // doesn't reject extra keys inside values, so this
                    // compiles: the runtime check is what stops it.
                    values: {
                        title: "Brief Encounter",
                        year: 1945,
                        searchTitle: "nope",
                    },
                }),
            ).rejects.toThrow(
                'Field "searchTitle" on model "film" is a generated column, so it can\'t be given a value',
            );
        });
    });

    test("updateOne refuses a value for a generated column", async () => {
        await withFilms(db, async (db) => {
            await expect(
                db.updateOne("film", {
                    // @ts-expect-error generated columns can't be written
                    set: { searchTitle: "nope" },
                    where: { id: 1 },
                }),
            ).rejects.toThrow(
                /"searchTitle" on model "film" is a generated column/,
            );
        });
    });

    test("upserts refuse to set a generated column", async () => {
        await withFilms(db, async (db) => {
            await expect(
                db.createOne("film", {
                    values: { title: "Brief Encounter", year: 1945 },
                    onConflict: {
                        do: "update",
                        target: ["title"],
                        // @ts-expect-error generated columns can't be written
                        set: ["searchTitle"],
                    },
                }),
            ).rejects.toThrow(
                /"searchTitle" on model "film" is a generated column/,
            );
        });
    });

    test("upserts refuse to set a generated column with an object", async () => {
        await withFilms(db, async (db) => {
            await expect(
                db.createOne("film", {
                    values: { title: "Brief Encounter", year: 1945 },
                    onConflict: {
                        do: "update",
                        target: ["title"],
                        // @ts-expect-error generated columns can't be written
                        set: { searchTitle: "nope" },
                    },
                }),
            ).rejects.toThrow(
                /"searchTitle" on model "film" is a generated column/,
            );
        });
    });

    test("upserts refuse to set a generated column with a callback", async () => {
        await withFilms(db, async (db) => {
            await expect(
                db.createOne("film", {
                    values: { title: "Brief Encounter", year: 1945 },
                    onConflict: {
                        do: "update",
                        target: ["title"],
                        // @ts-expect-error generated columns can't be written
                        set: ({ excluded }) => ({
                            searchTitle: excluded.title,
                        }),
                    },
                }),
            ).rejects.toThrow(
                /"searchTitle" on model "film" is a generated column/,
            );
        });
    });

    test("upserts and updates refuse a generated column set by middleware", async () => {
        await withFilms(db, async (db) => {
            const { id } = await db.createOne("film", {
                values: { title: "Brief Encounter", year: 1944 },
                returning: ["id"],
            });
            const withMiddleware = db.middleware([
                {
                    set: (_config, _model, set) => ({
                        ...set,
                        searchTitle: "x",
                    }),
                },
            ]);
            const message =
                /"searchTitle" on model "film" is a generated column/;
            await expect(
                withMiddleware.createOne("film", {
                    values: { title: "Brief Encounter", year: 1945 },
                    onConflict: {
                        do: "update",
                        target: ["title"],
                        set: ["year"],
                    },
                }),
            ).rejects.toThrow(message);
            await expect(
                withMiddleware.updateOne("film", {
                    set: { year: 1945 },
                    where: { id },
                }),
            ).rejects.toThrow(message);
        });
    });

    test("createOne refuses a generated column added by middleware", async () => {
        await withFilms(db, async (db) => {
            const withMiddleware = db.middleware([
                {
                    values: (_config, _model, values) => ({
                        ...values,
                        searchTitle: "x",
                    }),
                },
            ]);
            await expect(
                withMiddleware.createOne("film", {
                    values: { title: "Brief Encounter", year: 1945 },
                }),
            ).rejects.toThrow(
                /"searchTitle" on model "film" is a generated column/,
            );
        });
    });

    test("the factory doesn't generate values for generated columns", async () => {
        const factory = makeFactory<typeof config.models>(db.config);
        const values = factory.film({ title: "Brief Encounter" });
        expect(values).not.toHaveProperty("searchTitle");

        await withFilms(db, async (db) => {
            const created = await db.createOne("film", {
                values,
                returning: ["searchTitle"],
            });
            expect(created.searchTitle).toBe("brief encounter");
        });
    });
});
