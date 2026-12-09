import pg from "pg";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import yargs from "yargs";

import { dbDrop } from "./db-drop.js";
import { dbPush } from "./db-push.js";

describe("db drop", () => {
    let db: pg.Client;

    beforeEach(async () => {
        db = new pg.Client();
        await db.connect();
    });

    afterEach(async () => {
        await db.end();
    });

    test("drops the tables for the models defined in the config", async () => {
        await yargs().command(dbPush).parseAsync("push");
        await db.query(
            "CREATE TABLE orm_cli_test.not_a_model (id integer PRIMARY KEY)",
        );

        await yargs().command(dbDrop).parseAsync("drop");

        const result = await db.query(
            "SELECT table_name FROM information_schema.tables WHERE table_schema = 'orm_cli_test'",
        );
        expect(result.rows.map((r) => r.table_name)).toEqual(["not_a_model"]);
    });
});
