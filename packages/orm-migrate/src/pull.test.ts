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
});
