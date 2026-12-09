import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { orm } from "@casekit/orm";

import { drop } from "#drop.js";
import { run } from "#migrations/run.js";

describe("drop", () => {
    const db = orm({
        schema: "migrate-drop-test",
        models: {
            profile: { fields: { id: { type: "text", primaryKey: true } } },
        },
    });

    beforeAll(async () => {
        await db.connect();
    });

    afterAll(async () => {
        await db.query`DROP SCHEMA IF EXISTS "migrate-drop-test" CASCADE;`;
        await db.close();
    });

    test("drops the models' tables and leaves everything else", async () => {
        await db.query`DROP SCHEMA IF EXISTS "migrate-drop-test" CASCADE;`;
        await db.query`
            CREATE SCHEMA "migrate-drop-test";
            CREATE TABLE "migrate-drop-test"."user" (id text PRIMARY KEY);
            CREATE TABLE "migrate-drop-test"."profile" (id text PRIMARY KEY);
        `;

        await drop(db);

        const tables = await db.query<{ name: string }>`
            SELECT table_name AS name FROM information_schema.tables
            WHERE table_schema = 'migrate-drop-test'
        `;
        expect(tables.map((t) => t.name)).toEqual(["user"]);
    });

    test("forgets migration history, so migrate recreates the tables", async () => {
        const migration = {
            name: `drop_test_${Date.now()}_create_profile`,
            sql: `CREATE TABLE "migrate-drop-test"."profile" (id text PRIMARY KEY);`,
            checksum: "drop-test",
        };

        await db.query`DROP SCHEMA IF EXISTS "migrate-drop-test" CASCADE;`;
        await db.query`CREATE SCHEMA "migrate-drop-test";`;
        expect((await run(db, [migration])).applied).toEqual([migration.name]);

        await drop(db);

        expect((await run(db, [migration])).applied).toEqual([migration.name]);
        const tables = await db.query<{ name: string }>`
            SELECT table_name AS name FROM information_schema.tables
            WHERE table_schema = 'migrate-drop-test'
        `;
        expect(tables.map((t) => t.name)).toEqual(["profile"]);
    });
});
