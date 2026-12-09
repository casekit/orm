import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { orm } from "@casekit/orm";

import { ensureMigrationTable } from "#migrations/tracking.js";
import { pull } from "#pull.js";

describe("pull", () => {
    const db = orm({ models: {} });

    beforeAll(async () => {
        await db.connect();
    });

    afterAll(async () => {
        await db.close();
    });

    test("never returns the migrations tracking table", async () => {
        await ensureMigrationTable(db);

        const tables = await pull(db, ["public"]);

        expect(tables.map((t) => `${t.schema}.${t.name}`)).not.toContain(
            "public._orm_migrations",
        );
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
});
