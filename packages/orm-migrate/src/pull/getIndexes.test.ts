import {
    afterAll,
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    test,
} from "vitest";

import { orm, sql } from "@casekit/orm";

import { getIndexes } from "./getIndexes.js";

const schema = "migrate-get-indexes-test";

describe("getIndexes", () => {
    const db = orm({ schema, models: {} });

    beforeAll(async () => {
        await db.connect();
    });

    afterAll(async () => {
        await db.close();
    });

    beforeEach(async () => {
        await db.query`DROP SCHEMA IF EXISTS "migrate-get-indexes-test" CASCADE;`;
        await db.query`CREATE SCHEMA "migrate-get-indexes-test";`;
        await db.query`
            CREATE TABLE "migrate-get-indexes-test"."films" (
                "id" SERIAL PRIMARY KEY,
                "title" TEXT NOT NULL,
                "actor_id" INTEGER NOT NULL,
                "created_at" TIMESTAMPTZ NOT NULL,
                "deleted_at" TIMESTAMPTZ,
                "during" TSRANGE,
                "metadata" JSONB,
                CONSTRAINT "films_title_ukey" UNIQUE ("title"),
                CONSTRAINT "no_overlap" EXCLUDE USING gist ("during" WITH &&)
            );
        `;
    });

    afterEach(async () => {
        await db.query`DROP SCHEMA IF EXISTS "migrate-get-indexes-test" CASCADE;`;
    });

    test("leaves out primary key, unique and exclusion constraint indexes", async () => {
        await db.query(
            sql`CREATE UNIQUE INDEX "films_lower_title" ON "migrate-get-indexes-test"."films" (lower(title));`,
        );
        const result = await db.query(getIndexes([schema]));
        expect(result).toEqual([]);
    });

    test("returns a multi-column index with sort orders", async () => {
        await db.query(
            sql`CREATE INDEX "films_feed" ON "migrate-get-indexes-test"."films" ("actor_id", "created_at" DESC, "deleted_at" NULLS FIRST);`,
        );
        const result = await db.query(getIndexes([schema]));
        expect(result).toEqual([
            {
                schema,
                table: "films",
                name: "films_feed",
                method: "btree",
                columns: [
                    {
                        column: "actor_id",
                        definition: "actor_id",
                        order: "asc",
                        nulls: "last",
                        opclass: null,
                        defaultOpclass: expect.any(String),
                    },
                    {
                        column: "created_at",
                        definition: "created_at",
                        order: "desc",
                        nulls: "first",
                        opclass: null,
                        defaultOpclass: expect.any(String),
                    },
                    {
                        column: "deleted_at",
                        definition: "deleted_at",
                        order: "asc",
                        nulls: "first",
                        opclass: null,
                        defaultOpclass: expect.any(String),
                    },
                ],
                include: [],
                where: null,
                definition: expect.stringContaining(
                    "CREATE INDEX films_feed ON",
                ),
                valid: true,
            },
        ]);
    });

    test("returns the method and a non-default operator class", async () => {
        await db.query(
            sql`CREATE INDEX "films_metadata" ON "migrate-get-indexes-test"."films" USING gin ("metadata" jsonb_path_ops);`,
        );
        await db.query(
            sql`CREATE INDEX "films_title_pattern" ON "migrate-get-indexes-test"."films" ("title" text_pattern_ops);`,
        );
        await db.query(
            sql`CREATE INDEX "films_title" ON "migrate-get-indexes-test"."films" USING hash ("title");`,
        );
        const result = await db.query(getIndexes([schema]));
        expect(
            result.map((i) => ({
                name: i.name,
                method: i.method,
                opclass: i.columns.map((c) => c.opclass),
            })),
        ).toEqual([
            {
                name: "films_metadata",
                method: "gin",
                opclass: ["jsonb_path_ops"],
            },
            { name: "films_title", method: "hash", opclass: [null] },
            {
                name: "films_title_pattern",
                method: "btree",
                opclass: ["text_pattern_ops"],
            },
        ]);
    });

    test("returns expressions, predicates, and included columns apart from the key", async () => {
        await db.query(
            sql`CREATE INDEX "films_lower_title" ON "migrate-get-indexes-test"."films" ("actor_id", lower(title)) INCLUDE ("created_at") WHERE deleted_at IS NULL;`,
        );
        const result = await db.query(getIndexes([schema]));
        expect(result).toEqual([
            expect.objectContaining({
                name: "films_lower_title",
                columns: [
                    expect.objectContaining({
                        column: "actor_id",
                        definition: "actor_id",
                    }),
                    expect.objectContaining({
                        column: null,
                        definition: "lower(title)",
                    }),
                ],
                include: ["created_at"],
                where: "(deleted_at IS NULL)",
            }),
        ]);
    });

    test("returns a key with its own collation like an expression", async () => {
        await db.query(
            sql`CREATE INDEX "films_title_c" ON "migrate-get-indexes-test"."films" ("title" COLLATE "C", "actor_id");`,
        );
        const result = await db.query(getIndexes([schema]));
        expect(result[0]!.definition).toContain(
            '(title COLLATE "C", actor_id)',
        );
        expect(result[0]!.columns).toEqual([
            expect.objectContaining({ column: null, definition: "title" }),
            expect.objectContaining({ column: "actor_id" }),
        ]);
    });

    test("leaves out a partition's indexes that belong to its parent's", async () => {
        await db.query(
            sql`CREATE TABLE "migrate-get-indexes-test"."events" ("year" INTEGER, "name" TEXT) PARTITION BY LIST ("year");`,
        );
        await db.query(
            sql`CREATE TABLE "migrate-get-indexes-test"."events_2026" PARTITION OF "migrate-get-indexes-test"."events" FOR VALUES IN (2026);`,
        );
        await db.query(
            sql`CREATE INDEX "events_name_idx" ON "migrate-get-indexes-test"."events" ("name");`,
        );
        await db.query(
            sql`CREATE INDEX "events_2026_year_idx" ON "migrate-get-indexes-test"."events_2026" ("year");`,
        );
        const result = await db.query(getIndexes([schema]));
        expect(result.map((index) => index.name)).toEqual([
            "events_name_idx",
            "events_2026_year_idx",
        ]);
    });

    test("returns a key with operator class parameters like an expression", async () => {
        await db.query(
            sql`ALTER TABLE "migrate-get-indexes-test"."films" ADD COLUMN "search" TSVECTOR;`,
        );
        await db.query(
            sql`CREATE INDEX "films_search" ON "migrate-get-indexes-test"."films" USING gist ("search" tsvector_ops (siglen = 32));`,
        );
        const result = await db.query(getIndexes([schema]));
        expect(result[0]!.columns).toEqual([
            expect.objectContaining({ column: null, definition: "search" }),
        ]);
        expect(result[0]!.definition).toContain("siglen='32'");
    });

    test("returns a key whose operator class needs quoting like an expression", async () => {
        await db.query(
            sql`CREATE OPERATOR CLASS "migrate-get-indexes-test"."MyOps" FOR TYPE integer USING btree AS OPERATOR 1 <, OPERATOR 2 <=, OPERATOR 3 =, OPERATOR 4 >=, OPERATOR 5 >, FUNCTION 1 btint4cmp(integer, integer);`,
        );
        await db.query(
            sql`CREATE INDEX "films_actor" ON "migrate-get-indexes-test"."films" ("actor_id" "migrate-get-indexes-test"."MyOps");`,
        );
        const result = await db.query(getIndexes([schema]));
        expect(result[0]!.columns).toEqual([
            expect.objectContaining({ column: null, definition: "actor_id" }),
        ]);
        expect(result[0]!.definition).toContain(
            '"migrate-get-indexes-test"."MyOps"',
        );
    });

    test("includes an operator class's schema if it isn't on the search path", async () => {
        await db.query`DROP SCHEMA IF EXISTS migrate_get_indexes_ops CASCADE;`;
        await db.query`CREATE SCHEMA migrate_get_indexes_ops;`;
        try {
            await db.query(
                sql`CREATE OPERATOR CLASS migrate_get_indexes_ops.my_ops FOR TYPE integer USING btree AS OPERATOR 1 <, OPERATOR 2 <=, OPERATOR 3 =, OPERATOR 4 >=, OPERATOR 5 >, FUNCTION 1 btint4cmp(integer, integer);`,
            );
            await db.query(
                sql`CREATE INDEX "films_actor" ON "migrate-get-indexes-test"."films" ("actor_id" migrate_get_indexes_ops.my_ops, "title" text_pattern_ops);`,
            );
            const result = await db.query(getIndexes([schema]));
            expect(result[0]!.columns).toEqual([
                expect.objectContaining({
                    column: "actor_id",
                    opclass: "migrate_get_indexes_ops.my_ops",
                }),
                expect.objectContaining({
                    column: "title",
                    opclass: "text_pattern_ops",
                }),
            ]);
        } finally {
            await db.query`DROP SCHEMA migrate_get_indexes_ops CASCADE;`;
        }
    });

    test("keeps an operator class that's the default for another type", async () => {
        await db.query(
            sql`CREATE DOMAIN "migrate-get-indexes-test"."flags" AS bit(3);`,
        );
        await db.query(
            sql`CREATE TABLE "migrate-get-indexes-test"."codes" (a bit(3), b "migrate-get-indexes-test"."flags", c varchar, d cidr, e int[]);`,
        );
        await db.query(
            sql`CREATE INDEX "codes_default" ON "migrate-get-indexes-test"."codes" (a, b, c, d, e);`,
        );
        await db.query(
            sql`CREATE INDEX "codes_explicit" ON "migrate-get-indexes-test"."codes" (a varbit_ops, b varbit_ops, c bpchar_ops);`,
        );
        const result = await db.query(getIndexes([schema]));
        const opclasses = (name: string) =>
            result
                .find((index) => index.name === name)!
                .columns.map((c) => [c.opclass, c.defaultOpclass]);

        expect(opclasses("codes_default")).toEqual([
            [null, "bit_ops"],
            [null, "bit_ops"],
            [null, "text_ops"],
            [null, "inet_ops"],
            [null, "array_ops"],
        ]);
        expect(opclasses("codes_explicit")).toEqual([
            ["varbit_ops", null],
            ["varbit_ops", null],
            ["bpchar_ops", null],
        ]);
    });

    test("only returns indexes in the given schemas", async () => {
        await db.query(
            sql`CREATE INDEX "films_actor_id_idx" ON "migrate-get-indexes-test"."films" ("actor_id");`,
        );
        const result = await db.query(getIndexes(["some-other-schema"]));
        expect(result).toEqual([]);
    });
});
