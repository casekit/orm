import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { orm } from "@casekit/orm";
import { SQLStatement } from "@casekit/sql";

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

describe("generate creates new tables with their constraints", () => {
    const newSchema = "migrate-generate-new-tables-test";

    const makeNewTablesDb = () =>
        orm({
            schema: newSchema,
            models: {
                // book is declared first, so its foreign key to author must
                // still come after author is created.
                book: {
                    fields: {
                        id: { type: "uuid", primaryKey: true },
                        isbn: { type: "text", unique: true },
                        authorId: {
                            column: "author_id",
                            type: "uuid",
                            references: { model: "author", field: "id" },
                        },
                    },
                },
                author: { fields: { id: { type: "uuid", primaryKey: true } } },
            },
        });

    const withNewTablesDb = async <T>(
        fn: (db: ReturnType<typeof makeNewTablesDb>) => Promise<T>,
    ) => {
        const conn = makeNewTablesDb();
        await conn.connect();
        try {
            return await fn(conn);
        } finally {
            await conn.close();
        }
    };

    beforeEach(async () => {
        await withNewTablesDb(async (db) => {
            await db.query`DROP SCHEMA IF EXISTS "migrate-generate-new-tables-test" CASCADE;`;
        });
    });

    afterEach(async () => {
        await withNewTablesDb(async (db) => {
            await db.query`DROP SCHEMA IF EXISTS "migrate-generate-new-tables-test" CASCADE;`;
        });
    });

    test("includes unique constraints and foreign keys, so a second generate finds nothing", async () => {
        const first = await withNewTablesDb(generate);
        expect(first?.sql).toContain(`CREATE UNIQUE INDEX "book_isbn_ukey"`);
        expect(first?.sql).toContain(`FOREIGN KEY ("author_id")`);

        await withNewTablesDb(async (db) => {
            await db.transact(async (tx) => {
                await tx.query(new SQLStatement(first!.sql));
            });
        });

        expect(await withNewTablesDb(generate)).toBeNull();
    });
});
