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

import { getTables } from "./getTables.js";

const schema = "migrate-get-tables-test";
const otherSchema = "migrate-get-tables-test-other";

describe("getTables", () => {
    const db = orm({ schema, models: {} });

    const dropSchemas = async () => {
        await db.query`DROP SCHEMA IF EXISTS "migrate-get-tables-test" CASCADE;`;
        await db.query`DROP SCHEMA IF EXISTS "migrate-get-tables-test-other" CASCADE;`;
    };

    beforeAll(async () => {
        await db.connect();
    });

    afterAll(async () => {
        await db.close();
    });

    beforeEach(async () => {
        await dropSchemas();
        await db.query`CREATE SCHEMA "migrate-get-tables-test";`;
        await db.query`CREATE SCHEMA "migrate-get-tables-test-other";`;
    });

    afterEach(dropSchemas);

    test("returns nothing for an empty schema", async () => {
        expect(await db.query(getTables([schema]))).toEqual([]);
    });

    test("returns tables with and without columns", async () => {
        await db.query`CREATE TABLE "migrate-get-tables-test"."films" ("id" INTEGER);`;
        await db.query`CREATE TABLE "migrate-get-tables-test"."empty" ();`;
        expect(await db.query(getTables([schema]))).toEqual([
            { schema, name: "empty" },
            { schema, name: "films" },
        ]);
    });

    test("returns partitioned tables and their partitions", async () => {
        await db.query`CREATE TABLE "migrate-get-tables-test"."events" ("year" INTEGER) PARTITION BY LIST ("year");`;
        await db.query`CREATE TABLE "migrate-get-tables-test"."events_2026" PARTITION OF "migrate-get-tables-test"."events" FOR VALUES IN (2026);`;
        expect(await db.query(getTables([schema]))).toEqual([
            { schema, name: "events" },
            { schema, name: "events_2026" },
        ]);
    });

    test("leaves out views, materialized views, sequences and indexes", async () => {
        await db.query`CREATE TABLE "migrate-get-tables-test"."films" ("id" SERIAL PRIMARY KEY);`;
        await db.query`CREATE VIEW "migrate-get-tables-test"."film_view" AS SELECT 1 AS "id";`;
        await db.query`CREATE MATERIALIZED VIEW "migrate-get-tables-test"."film_matview" AS SELECT 1 AS "id";`;
        expect(await db.query(getTables([schema]))).toEqual([
            { schema, name: "films" },
        ]);
    });

    test("only returns tables in the given schemas", async () => {
        await db.query`CREATE TABLE "migrate-get-tables-test"."films" ("id" INTEGER);`;
        await db.query`CREATE TABLE "migrate-get-tables-test-other"."actors" ("id" INTEGER);`;
        expect(await db.query(getTables([schema]))).toEqual([
            { schema, name: "films" },
        ]);
        expect(await db.query(getTables([schema, otherSchema]))).toEqual([
            { schema, name: "films" },
            { schema: otherSchema, name: "actors" },
        ]);
    });
});
