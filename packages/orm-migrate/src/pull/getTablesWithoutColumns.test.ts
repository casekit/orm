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

import { getTablesWithoutColumns } from "./getTablesWithoutColumns.js";

const schema = "migrate-get-columnless-test";
const otherSchema = "migrate-get-columnless-test-other";

describe("getTablesWithoutColumns", () => {
    const db = orm({ schema, models: {} });

    const dropSchemas = async () => {
        await db.query`DROP SCHEMA IF EXISTS "migrate-get-columnless-test" CASCADE;`;
        await db.query`DROP SCHEMA IF EXISTS "migrate-get-columnless-test-other" CASCADE;`;
    };

    beforeAll(async () => {
        await db.connect();
    });

    afterAll(async () => {
        await db.close();
    });

    beforeEach(async () => {
        await dropSchemas();
        await db.query`CREATE SCHEMA "migrate-get-columnless-test";`;
        await db.query`CREATE SCHEMA "migrate-get-columnless-test-other";`;
    });

    afterEach(dropSchemas);

    test("returns nothing for an empty schema", async () => {
        expect(await db.query(getTablesWithoutColumns([schema]))).toEqual([]);
    });

    test("returns only tables without columns", async () => {
        await db.query`CREATE TABLE "migrate-get-columnless-test"."films" ("id" INTEGER);`;
        await db.query`CREATE TABLE "migrate-get-columnless-test"."empty" ();`;
        expect(await db.query(getTablesWithoutColumns([schema]))).toEqual([
            { schema, name: "empty" },
        ]);
    });

    test("returns a table whose columns have all been dropped", async () => {
        await db.query`CREATE TABLE "migrate-get-columnless-test"."films" ("id" INTEGER);`;
        await db.query`ALTER TABLE "migrate-get-columnless-test"."films" DROP COLUMN "id";`;
        expect(await db.query(getTablesWithoutColumns([schema]))).toEqual([
            { schema, name: "films" },
        ]);
    });

    test("leaves out views", async () => {
        await db.query`CREATE VIEW "migrate-get-columnless-test"."empty_view" AS SELECT;`;
        expect(await db.query(getTablesWithoutColumns([schema]))).toEqual([]);
    });

    test("only returns tables in the given schemas", async () => {
        await db.query`CREATE TABLE "migrate-get-columnless-test"."films" ();`;
        await db.query`CREATE TABLE "migrate-get-columnless-test-other"."actors" ();`;
        expect(await db.query(getTablesWithoutColumns([schema]))).toEqual([
            { schema, name: "films" },
        ]);
        expect(
            await db.query(getTablesWithoutColumns([schema, otherSchema])),
        ).toEqual([
            { schema, name: "films" },
            { schema: otherSchema, name: "actors" },
        ]);
    });
});
