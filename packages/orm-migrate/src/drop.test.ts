import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { orm } from "@casekit/orm";

import { drop } from "#drop.js";

describe("drop", () => {
    const db = orm({
        schema: "migrate-drop-test",
        models: {
            profile: { fields: { id: { type: "text", primaryKey: true } } },
        },
        unmanaged: ["user"],
    });

    beforeAll(async () => {
        await db.connect();
    });

    afterAll(async () => {
        await db.query`DROP SCHEMA IF EXISTS "migrate-drop-test" CASCADE;`;
        await db.close();
    });

    const tables = async (schema: string) =>
        (
            await db.query<{ name: string }>`
                SELECT table_name AS name FROM information_schema.tables
                WHERE table_schema = ${schema} ORDER BY table_name
            `
        ).map((r) => r.name);

    test("drops the models' tables but keeps unmanaged ones", async () => {
        await db.query`DROP SCHEMA IF EXISTS "migrate-drop-test" CASCADE;`;
        await db.query`
            CREATE SCHEMA "migrate-drop-test";
            CREATE TABLE "migrate-drop-test"."user" (id text PRIMARY KEY);
            CREATE TABLE "migrate-drop-test"."profile" (id text PRIMARY KEY);
        `;

        await drop(db);

        expect(await tables("migrate-drop-test")).toEqual(["user"]);
    });
});
