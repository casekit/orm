import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { orm } from "@casekit/orm";

import { pull } from "#pull.js";

describe("pull", () => {
    const db = orm({ models: {} });

    beforeAll(async () => {
        await db.connect();
    });

    afterAll(async () => {
        await db.close();
    });

    test("returns tables that have no models, for db pull", async () => {
        await db.transact(
            async (db) => {
                await db.query`CREATE SCHEMA "migrate-pull-test";`;
                await db.query`CREATE TABLE "migrate-pull-test"."user" (id text PRIMARY KEY);`;

                const tables = await pull(db, ["migrate-pull-test"]);

                expect(tables.map((t) => t.name)).toEqual(["user"]);
            },
            { rollback: true },
        );
    });

    test("leaves out a table whose columns the user can't see, rather than returning it as empty", async () => {
        await db.transact(
            async (db) => {
                await db.query`CREATE SCHEMA "migrate-pull-test";`;
                await db.query`CREATE TABLE "migrate-pull-test"."hidden" (id text PRIMARY KEY, CHECK (id <> ''));`;
                await db.query`CREATE TABLE "migrate-pull-test"."visible" (id text PRIMARY KEY);`;
                await db.query`CREATE TABLE "migrate-pull-test"."columnless" (CHECK (true));`;
                // Rolled back with everything else
                await db.query`CREATE ROLE "migrate-pull-test-role";`;
                await db.query`GRANT USAGE ON SCHEMA "migrate-pull-test" TO "migrate-pull-test-role";`;
                await db.query`GRANT SELECT ON "migrate-pull-test"."visible" TO "migrate-pull-test-role";`;
                await db.query`SET LOCAL ROLE "migrate-pull-test-role";`;

                const tables = await pull(db, ["migrate-pull-test"]);

                expect(
                    tables.map((t) => [
                        t.name,
                        t.columns.length,
                        t.checks?.length,
                    ]),
                ).toEqual([
                    ["columnless", 0, 1],
                    ["visible", 1, 0],
                ]);
            },
            { rollback: true },
        );
    });
});
