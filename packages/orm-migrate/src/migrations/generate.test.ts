import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { orm } from "@casekit/orm";
import type { ExtensionDefinition } from "@casekit/orm-schema";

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

describe("generate leaves extensions the config doesn't list alone", () => {
    const extSchema = "migrate-generate-extensions-test";

    const makeExtDb = (extensions: ExtensionDefinition[]) =>
        orm({
            schema: extSchema,
            extensions,
            models: {
                thing: { fields: { id: { type: "text", primaryKey: true } } },
            },
        });

    const withExtDb = async <T>(
        extensions: ExtensionDefinition[],
        fn: (db: ReturnType<typeof makeExtDb>) => Promise<T>,
    ) => {
        const conn = makeExtDb(extensions);
        await conn.connect();
        try {
            return await fn(conn);
        } finally {
            await conn.close();
        }
    };

    beforeEach(async () => {
        await withExtDb([], async (db) => {
            await db.query`DROP SCHEMA IF EXISTS "migrate-generate-extensions-test" CASCADE;`;
            await db.query`CREATE SCHEMA "migrate-generate-extensions-test";`;
            // Installed by something other than casekit, e.g. an init script.
            await db.query`CREATE EXTENSION isn SCHEMA "migrate-generate-extensions-test";`;
            await db.query`CREATE TABLE "migrate-generate-extensions-test"."thing" (id text PRIMARY KEY);`;
        });
    });

    afterEach(async () => {
        await withExtDb([], async (db) => {
            await db.query`DROP SCHEMA IF EXISTS "migrate-generate-extensions-test" CASCADE;`;
            await db.query`DROP EXTENSION IF EXISTS seg;`;
        });
    });

    test("doesn't drop an extension missing from the config", async () => {
        expect(await withExtDb([], generate)).toBeNull();
    });

    test("still creates an extension the config lists", async () => {
        const result = await withExtDb(["isn", "hstore"], generate);
        expect(result?.sql).toContain(
            `CREATE EXTENSION IF NOT EXISTS "hstore"`,
        );
        expect(result?.sql).not.toContain(`"isn"`);
    });

    test("finds a listed extension installed outside the models' schemas", async () => {
        await withExtDb([], async (db) => {
            await db.query`CREATE EXTENSION seg SCHEMA public;`;
        });
        expect(await withExtDb(["seg"], generate)).toBeNull();
        expect(
            await withExtDb([{ name: "seg", schema: extSchema }], generate),
        ).toBeNull();
    });

    test("creates an extension without a schema unless one is given", async () => {
        const result = await withExtDb(
            ["hstore", { name: "seg", schema: extSchema }],
            generate,
        );
        expect(result?.sql).toContain(
            `CREATE EXTENSION IF NOT EXISTS "hstore";`,
        );
        expect(result?.sql).toContain(
            `CREATE EXTENSION IF NOT EXISTS "seg" SCHEMA "${extSchema}";`,
        );
    });
});
