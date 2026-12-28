import {
    afterAll,
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    test,
} from "vitest";

import { orm, sql } from "@casekit/orm";

import { getCheckConstraints } from "./getCheckConstraints.js";

describe("getCheckConstraints", () => {
    const schema = "migrate-get-check-constraints-test";
    const db = orm({ schema, models: {} });

    beforeAll(async () => {
        await db.connect();
    });

    afterAll(async () => {
        await db.close();
    });

    beforeEach(async () => {
        await db.query`DROP SCHEMA IF EXISTS "migrate-get-check-constraints-test" CASCADE;`;
        await db.query`CREATE SCHEMA IF NOT EXISTS "migrate-get-check-constraints-test";`;
    });

    afterEach(async () => {
        await db.query`DROP SCHEMA IF EXISTS "migrate-get-check-constraints-test" CASCADE;`;
    });

    test("with an empty database it returns no check constraints", async () => {
        const result = await db.query(getCheckConstraints([schema]));
        expect(result).toEqual([]);
    });

    test("returns table and column check constraints with Postgres's form of the expression", async () => {
        await db.query(sql`
            CREATE TABLE "migrate-get-check-constraints-test"."reviews" (
                "id" serial PRIMARY KEY,
                "rating" smallint NOT NULL CHECK (rating BETWEEN 1 AND 10),
                "status" text NOT NULL,
                CONSTRAINT "reviews_status_check" CHECK (status IN ('draft', 'published'))
            );
        `);

        const result = await db.query(getCheckConstraints([schema]));

        expect(result).toEqual([
            {
                schema,
                table: "reviews",
                name: "reviews_rating_check",
                expression: "((rating >= 1) AND (rating <= 10))",
            },
            {
                schema,
                table: "reviews",
                name: "reviews_status_check",
                expression:
                    "(status = ANY (ARRAY['draft'::text, 'published'::text]))",
            },
        ]);
    });

    test("leaves out NOT NULL, unique and foreign key constraints, and domain checks", async () => {
        await db.query(sql`
            CREATE DOMAIN "migrate-get-check-constraints-test"."positive" AS integer CHECK (VALUE > 0);
            CREATE TABLE "migrate-get-check-constraints-test"."a" (
                "id" integer PRIMARY KEY,
                "n" "migrate-get-check-constraints-test"."positive" NOT NULL UNIQUE
            );
            CREATE TABLE "migrate-get-check-constraints-test"."b" (
                "a_id" integer REFERENCES "migrate-get-check-constraints-test"."a" (id)
            );
        `);

        const result = await db.query(getCheckConstraints([schema]));
        expect(result).toEqual([]);
    });

    test("leaves out checks a child table inherits", async () => {
        await db.query(sql`
            CREATE TABLE "migrate-get-check-constraints-test"."parent" (
                "n" integer CONSTRAINT "parent_n_check" CHECK (n > 0)
            );
            CREATE TABLE "migrate-get-check-constraints-test"."child" ()
                INHERITS ("migrate-get-check-constraints-test"."parent");
        `);

        const result = await db.query(getCheckConstraints([schema]));
        expect(result.map((c) => `${c.table}.${c.name}`)).toEqual([
            "parent.parent_n_check",
        ]);
    });

    test("leaves out an inherited check that the child also declares", async () => {
        // The child's check is merged with the parent's: it's local and
        // inherited at once, and Postgres won't drop it from the child.
        await db.query(sql`
            CREATE TABLE "migrate-get-check-constraints-test"."parent" (
                "n" integer CONSTRAINT "parent_n_check" CHECK (n > 0)
            );
            CREATE TABLE "migrate-get-check-constraints-test"."child" (
                "n" integer CONSTRAINT "parent_n_check" CHECK (n > 0)
            ) INHERITS ("migrate-get-check-constraints-test"."parent");
        `);

        const result = await db.query(getCheckConstraints([schema]));
        expect(result.map((c) => `${c.table}.${c.name}`)).toEqual([
            "parent.parent_n_check",
        ]);
    });

    test("only returns check constraints in the given schemas", async () => {
        await db.query(sql`
            CREATE TABLE "migrate-get-check-constraints-test"."reviews" (
                "rating" smallint CHECK (rating > 0)
            );
        `);

        const result = await db.query(getCheckConstraints(["other"]));
        expect(result).toEqual([]);
    });
});
