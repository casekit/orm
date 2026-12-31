import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { type ModelDefinition, SQLStatement, orm, sql } from "@casekit/orm";

import { generate } from "./generate.js";

const schema = "migrate-generate-modelled-test";

const makeDb = () =>
    orm({
        schema,
        models: {
            team: { fields: { id: { type: "text", primaryKey: true } } },
            profile: {
                fields: {
                    id: { type: "text", primaryKey: true },
                    userId: { column: "user_id", type: "text" },
                    teamId: {
                        column: "team_id",
                        type: "text",
                        references: { model: "team", field: "id" },
                    },
                },
            },
        },
    });

const withDb = async <T>(fn: (db: ReturnType<typeof makeDb>) => Promise<T>) => {
    const conn = makeDb();
    await conn.connect();
    try {
        return await fn(conn);
    } finally {
        await conn.close();
    }
};

describe("generate only manages tables that have models", () => {
    beforeEach(async () => {
        await withDb(async (db) => {
            await db.query`DROP SCHEMA IF EXISTS "migrate-generate-modelled-test" CASCADE;`;
            await db.query`CREATE SCHEMA "migrate-generate-modelled-test";`;
            // "user" and "session" have no models (owned by another tool, or
            // their models were deleted). "profile" has a model plus a
            // hand-written foreign key to "user", which no model can declare.
            await db.query`
                CREATE TABLE "migrate-generate-modelled-test"."user" (id text PRIMARY KEY);
                CREATE TABLE "migrate-generate-modelled-test"."session" (
                    id text PRIMARY KEY,
                    user_id text NOT NULL REFERENCES "migrate-generate-modelled-test"."user" (id)
                );
                CREATE TABLE "migrate-generate-modelled-test"."team" (id text PRIMARY KEY);
                CREATE TABLE "migrate-generate-modelled-test"."profile" (
                    id text PRIMARY KEY,
                    user_id text NOT NULL
                        CONSTRAINT profile_user_fk REFERENCES "migrate-generate-modelled-test"."user" (id),
                    team_id text NOT NULL
                );
            `;
        });
    });

    afterEach(async () => {
        await withDb(async (db) => {
            await db.query`DROP SCHEMA IF EXISTS "migrate-generate-modelled-test" CASCADE;`;
        });
    });

    test("leaves tables without models, and foreign keys to them, alone", async () => {
        const result = await withDb(generate);

        expect(result?.sql).not.toContain(`"${schema}"."user"`);
        expect(result?.sql).not.toContain(`"${schema}"."session"`);
        expect(result?.sql).not.toContain("profile_user_fk");
    });

    test("still manages the modelled tables", async () => {
        const result = await withDb(generate);

        // the profile → team foreign key is in the config but not the
        // database, so it's the one change to make
        expect(result?.operations.map((op) => op.type)).toEqual([
            "addForeignKey",
        ]);
    });
});

describe("generate manages indexes", () => {
    const indexSchema = "migrate-generate-indexes-test";

    const makeIndexDb = (indexes: ModelDefinition["indexes"]) =>
        orm({
            schema: indexSchema,
            models: {
                film: {
                    fields: {
                        id: { type: "uuid", primaryKey: true },
                        title: { type: "text" },
                        actorId: { column: "actor_id", type: "uuid" },
                        createdAt: { column: "created_at", type: "integer" },
                        deletedAt: {
                            column: "deleted_at",
                            type: "integer",
                            nullable: true,
                        },
                    },
                    indexes,
                },
            },
        });

    const indexes: ModelDefinition["indexes"] = [
        { fields: ["actorId", { field: "createdAt", order: "desc" }] },
        {
            name: "film_title_trgm",
            using: "gin",
            fields: [{ field: "title", opclass: "gin_trgm_ops" }],
        },
        {
            name: "film_lower_title",
            expression: sql`lower(title)`,
            where: sql`deleted_at IS NULL`,
        },
    ];

    const withIndexDb = async <T>(
        indexes: ModelDefinition["indexes"],
        fn: (db: ReturnType<typeof makeIndexDb>) => Promise<T>,
    ) => {
        const conn = makeIndexDb(indexes);
        await conn.connect();
        try {
            return await fn(conn);
        } finally {
            await conn.close();
        }
    };

    const migrate = (indexes: ModelDefinition["indexes"]) =>
        withIndexDb(indexes, async (db) => {
            const result = await generate(db);
            if (result) await db.query(new SQLStatement(result.sql));
            return result;
        });

    beforeEach(async () => {
        await withIndexDb([], async (db) => {
            // pg_trgm provides gin_trgm_ops. It lives in public so dropping
            // the test schema doesn't drop it, and no other test creates it.
            await db.query`CREATE EXTENSION IF NOT EXISTS pg_trgm SCHEMA public;`;
            await db.query`DROP SCHEMA IF EXISTS "migrate-generate-indexes-test" CASCADE;`;
            await db.query`CREATE SCHEMA "migrate-generate-indexes-test";`;
        });
    });

    afterEach(async () => {
        await withIndexDb([], async (db) => {
            await db.query`DROP SCHEMA IF EXISTS "migrate-generate-indexes-test" CASCADE;`;
        });
    });

    test("creates a new table's indexes, then has nothing left to do", async () => {
        const first = await migrate(indexes);
        expect(first?.operations.map((op) => op.type)).toEqual([
            "createSchema",
            "createTable",
            "createIndex",
            "createIndex",
            "createIndex",
        ]);
        expect(first?.sql).toContain(
            `CREATE INDEX "film_actor_id_created_at_idx" ON "${indexSchema}"."film" USING btree ("actor_id", "created_at" DESC);`,
        );
        expect(first?.sql).toContain(
            `CREATE INDEX "film_title_trgm" ON "${indexSchema}"."film" USING gin ("title" gin_trgm_ops);`,
        );
        expect(first?.sql).toContain(
            `CREATE INDEX "film_lower_title" ON "${indexSchema}"."film" USING btree (lower(title)) WHERE (deleted_at IS NULL);`,
        );

        // Postgres has rewritten the expression and predicate, and the
        // primary key's index is there too, but none of that counts as a
        // change
        expect(await migrate(indexes)).toBeNull();
    });

    test("renames, replaces and drops indexes that have changed", async () => {
        await migrate([
            { name: "film_feed", fields: ["actorId", "createdAt"] },
            { name: "film_title_trgm", fields: ["title"] },
            { name: "film_lower_title", expression: sql`lower(title)` },
            { fields: ["deletedAt"] },
        ]);

        const result = await migrate([
            { name: "film_actor_feed", fields: ["actorId", "createdAt"] },
            {
                name: "film_title_trgm",
                using: "gin",
                fields: [{ field: "title", opclass: "gin_trgm_ops" }],
            },
            { name: "film_lower_title", expression: sql`lower(title)` },
        ]);

        expect(result?.operations).toEqual([
            {
                type: "dropIndex",
                schema: indexSchema,
                table: "film",
                indexName: "film_title_trgm",
            },
            {
                type: "dropIndex",
                schema: indexSchema,
                table: "film",
                indexName: "film_deleted_at_idx",
            },
            {
                type: "renameIndex",
                schema: indexSchema,
                table: "film",
                oldName: "film_feed",
                newName: "film_actor_feed",
            },
            expect.objectContaining({
                type: "createIndex",
                index: expect.objectContaining({
                    name: "film_title_trgm",
                    method: "gin",
                }),
            }),
        ]);

        expect(
            await migrate([
                { name: "film_actor_feed", fields: ["actorId", "createdAt"] },
                {
                    name: "film_title_trgm",
                    using: "gin",
                    fields: [{ field: "title", opclass: "gin_trgm_ops" }],
                },
                { name: "film_lower_title", expression: sql`lower(title)` },
            ]),
        ).toBeNull();
    });

    test("has nothing to do for key lists Postgres reports differently", async () => {
        const indexes: ModelDefinition["indexes"] = [
            // a plain column written as an expression
            {
                name: "film_title_trgm",
                using: "gin",
                expression: sql`title GIN_TRGM_OPS`,
            },
            // the default operator class, named explicitly, in upper case
            { fields: [{ field: "title", opclass: "TEXT_OPS" }] },
            // an operator class name that Postgres swaps for the default
            { fields: [{ field: "createdAt", opclass: "timestamp_ops" }] },
            // an empty condition, and SQL ending in a comment
            { name: "film_empty_where", fields: ["actorId"], where: sql` ` },
            {
                name: "film_comments",
                expression: sql`lower(title) -- for search`,
                where: sql`deleted_at IS NULL -- live`,
            },
        ];
        expect(await migrate(indexes)).not.toBeNull();
        expect(await migrate(indexes)).toBeNull();
    });
});
