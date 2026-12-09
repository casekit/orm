import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { Config, orm } from "@casekit/orm";

import { generate } from "./generate.js";

const schema = "migrate-generate-unmanaged-test";

const models = {
    profile: {
        fields: {
            id: { type: "text", primaryKey: true },
            userId: { column: "user_id", type: "text" },
        },
    },
} as const;

const withDb = async <T>(
    config: Omit<Config, "models">,
    fn: (db: ReturnType<typeof orm>) => Promise<T>,
): Promise<T> => {
    const db = orm({ schema, models, ...config });
    await db.connect();
    try {
        return await fn(db);
    } finally {
        await db.close();
    }
};

describe("generate with unmanaged tables", () => {
    beforeEach(async () => {
        await withDb({}, async (db) => {
            await db.query`DROP SCHEMA IF EXISTS "migrate-generate-unmanaged-test" CASCADE;`;
            await db.query`CREATE SCHEMA "migrate-generate-unmanaged-test";`;
            // Tables owned by something else (say, an auth library), plus a
            // model table with a hand-written foreign key to one of them.
            await db.query`
                CREATE TABLE "migrate-generate-unmanaged-test"."user" (id text PRIMARY KEY);
                CREATE TABLE "migrate-generate-unmanaged-test"."session" (
                    id text PRIMARY KEY,
                    user_id text NOT NULL REFERENCES "migrate-generate-unmanaged-test"."user" (id)
                );
                CREATE TABLE "migrate-generate-unmanaged-test"."profile" (
                    id text PRIMARY KEY,
                    user_id text NOT NULL
                        CONSTRAINT profile_user_fk REFERENCES "migrate-generate-unmanaged-test"."user" (id)
                );
            `;
        });
    });

    afterEach(async () => {
        await withDb({}, async (db) => {
            await db.query`DROP SCHEMA IF EXISTS "migrate-generate-unmanaged-test" CASCADE;`;
        });
    });

    test("without unmanaged, generate drops the other tables and the foreign key", async () => {
        const result = await withDb({}, generate);

        expect(result?.sql).toContain(
            `DROP TABLE IF EXISTS "${schema}"."user"`,
        );
        expect(result?.sql).toContain(
            `DROP TABLE IF EXISTS "${schema}"."session"`,
        );
        expect(result?.sql).toContain(`DROP CONSTRAINT "profile_user_fk"`);
    });

    test("with them listed as unmanaged, generate leaves them alone", async () => {
        const result = await withDb(
            { unmanaged: ["user", "session"] },
            generate,
        );

        expect(result).toBeNull();
    });
});
