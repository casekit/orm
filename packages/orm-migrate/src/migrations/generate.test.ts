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

describe("generate treats type aliases as the same type", () => {
    const aliasSchema = "migrate-generate-type-aliases-test";

    const makeAliasDb = () =>
        orm({
            schema: aliasSchema,
            models: {
                event: {
                    fields: {
                        id: { type: "integer", primaryKey: true },
                        happenedAt: {
                            column: "happened_at",
                            type: "timestamptz",
                        },
                        localTime: { column: "local_time", type: "timestamp" },
                        startsAt: { column: "starts_at", type: "timetz" },
                        endsAt: { column: "ends_at", type: "time" },
                        code: { type: "varchar(12)" },
                        initial: { type: "char" },
                        seen: { type: "timestamptz[]" },
                    },
                },
            },
        });

    const withAliasDb = async <T>(
        fn: (db: ReturnType<typeof makeAliasDb>) => Promise<T>,
    ) => {
        const conn = makeAliasDb();
        await conn.connect();
        try {
            return await fn(conn);
        } finally {
            await conn.close();
        }
    };

    const dropSchema = () =>
        withAliasDb(async (db) => {
            await db.query`DROP SCHEMA IF EXISTS "migrate-generate-type-aliases-test" CASCADE;`;
        });

    beforeEach(dropSchema);
    afterEach(dropSchema);

    test("a second generate after applying the first finds nothing", async () => {
        const first = await withAliasDb(generate);
        expect(first).not.toBeNull();

        await withAliasDb(async (db) => {
            await db.transact(async (tx) => {
                await tx.query(new SQLStatement(first!.sql));
            });
        });

        expect((await withAliasDb(generate))?.sql ?? null).toBeNull();
    });
});
