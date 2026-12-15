import {
    afterAll,
    beforeAll,
    beforeEach,
    describe,
    expect,
    test,
} from "vitest";

import { createTestDB } from "./util/db.js";

const createUserAndFindIt = async (
    db: ReturnType<typeof createTestDB>["db"],
) => {
    await db.transact(
        async (db) => {
            await db.createOne("user", {
                values: {
                    id: 1,
                    name: "Ursula Le Guin",
                    email: "ursula@example.com",
                    role: "user",
                },
            });
            await db.findOne("user", {
                select: ["id", "email"],
                where: { email: "ursula@example.com" },
            });
        },
        { rollback: true },
    );
};

describe("query logging", () => {
    describe("by default", () => {
        const { db, logger } = createTestDB();

        beforeAll(async () => {
            await db.connect();
        });

        afterAll(async () => {
            await db.close();
        });

        beforeEach(() => {
            logger.clear();
        });

        test("logs queries at debug, not info", async () => {
            await createUserAndFindIt(db);

            expect(logger.logs.info).toEqual([]);
            expect(logger.logs.debug.map((e) => e.message)).toEqual([
                "Executing createOne",
                "Delegating findOne to findMany",
                "Executing findMany",
            ]);
        });

        test("includes the SQL but not the bound values", async () => {
            await createUserAndFindIt(db);

            const findMany = logger.logs.debug.find(
                (e) => e.message === "Executing findMany",
            );
            const details = findMany?.args[0] as Record<string, unknown>;
            expect(details["sql"]).toContain("SELECT");
            expect(details).not.toHaveProperty("values");
            expect(JSON.stringify(logger.logs)).not.toContain(
                "ursula@example.com",
            );
        });
    });

    describe("with logQueryValues: true", () => {
        const { db, logger } = createTestDB({ logQueryValues: true });

        beforeAll(async () => {
            await db.connect();
        });

        afterAll(async () => {
            await db.close();
        });

        beforeEach(() => {
            logger.clear();
        });

        test("includes the bound values", async () => {
            await createUserAndFindIt(db);

            const findMany = logger.logs.debug.find(
                (e) => e.message === "Executing findMany",
            );
            expect(findMany?.args[0]).toMatchObject({
                values: expect.arrayContaining([
                    "ursula@example.com",
                ]) as unknown,
            });
        });
    });
});
