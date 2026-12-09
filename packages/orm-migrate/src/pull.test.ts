import {
    afterAll,
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    test,
} from "vitest";

import { orm } from "@casekit/orm";

import { ensureMigrationTable } from "#migrations/tracking.js";
import { pull } from "#pull.js";

describe("pull", () => {
    const schema = "migrate-pull-test";
    const db = orm({
        schema,
        models: {},
        unmanaged: ["user", "public.session"],
    });

    beforeAll(async () => {
        await db.connect();
    });

    afterAll(async () => {
        await db.close();
    });

    beforeEach(async () => {
        await db.query`DROP SCHEMA IF EXISTS "migrate-pull-test" CASCADE;`;
        await db.query`CREATE SCHEMA "migrate-pull-test";`;
        await db.query`
            CREATE TABLE "migrate-pull-test"."user" (id text PRIMARY KEY);
            CREATE TABLE "migrate-pull-test"."team" (id text PRIMARY KEY);
            CREATE TABLE "migrate-pull-test"."profile" (
                id text PRIMARY KEY,
                user_id text NOT NULL
                    CONSTRAINT profile_user_fk REFERENCES "migrate-pull-test"."user" (id),
                team_id text
                    CONSTRAINT profile_team_fk REFERENCES "migrate-pull-test"."team" (id)
            );
        `;
    });

    afterEach(async () => {
        await db.query`DROP SCHEMA IF EXISTS "migrate-pull-test" CASCADE;`;
    });

    test("never returns the migrations tracking table", async () => {
        await ensureMigrationTable(db);

        const tables = await pull(db, ["public"]);

        expect(tables.map((t) => `${t.schema}.${t.name}`)).not.toContain(
            "public._orm_migrations",
        );
    });

    test("leaves out unmanaged tables", async () => {
        const tables = await pull(db, [schema]);

        expect(tables.map((t) => t.name).sort()).toEqual(["profile", "team"]);
    });

    test("leaves out foreign keys that reference unmanaged tables", async () => {
        const tables = await pull(db, [schema]);
        const profile = tables.find((t) => t.name === "profile")!;

        expect(profile.foreignKeys.map((fk) => fk.constraintName)).toEqual([
            "profile_team_fk",
        ]);
    });
});
