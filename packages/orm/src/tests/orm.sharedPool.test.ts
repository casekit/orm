import pg from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { config } from "@casekit/orm-fixtures";

import { orm } from "#orm.js";
import { mockLogger } from "./util/logger.js";

describe("sharing a pg.Pool with the rest of the app", () => {
    const pool = new pg.Pool();

    afterAll(async () => {
        await pool.end();
    });

    const makeDb = () =>
        orm({ ...config, connection: pool, logger: mockLogger() });

    const db1 = makeDb();
    const db2 = makeDb();

    beforeAll(async () => {
        await db1.connect();
        await db2.connect();
    });

    test("ORMs using the same pool see each other's committed writes", async () => {
        try {
            await db1.createOne("user", {
                values: {
                    id: 4242,
                    name: "Agnès Varda",
                    email: "agnes@example.com",
                    role: "user",
                },
            });

            const found = await db2.findOne("user", {
                select: ["name"],
                where: { id: 4242 },
            });
            expect(found).toEqual({ name: "Agnès Varda" });
            expect(pool.totalCount).toBeGreaterThan(0);
        } finally {
            await db1.deleteMany("user", { where: { id: 4242 } });
        }
    });

    test("closing the ORM leaves the pool open for its owner", async () => {
        await db1.close();
        await db2.close();

        expect(pool.ended).toBe(false);
        const result = await pool.query<{ ok: boolean }>("SELECT true AS ok");
        expect(result.rows[0]!.ok).toBe(true);
    });
});
