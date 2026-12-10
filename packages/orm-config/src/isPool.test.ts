import pg from "pg";
import { describe, expect, test } from "vitest";

import { isPool } from "./isPool.js";

describe("isPool", () => {
    test("recognises a pg.Pool", async () => {
        const pool = new pg.Pool();
        try {
            expect(isPool(pool)).toBe(true);
        } finally {
            await pool.end();
        }
    });

    test("recognises a pool-shaped object from another copy of pg", () => {
        const pool = {
            connect: () => Promise.resolve(),
            query: () => Promise.resolve(),
            end: () => Promise.resolve(),
            on: () => undefined,
        };
        expect(isPool(pool)).toBe(true);
    });

    test("doesn't treat connection settings as a pool", () => {
        expect(isPool(null)).toBe(false);
        expect(isPool(undefined)).toBe(false);
        expect(isPool({ connectionString: "postgres://localhost/db" })).toBe(
            false,
        );
        expect(isPool({ host: "localhost", database: "db", max: 10 })).toBe(
            false,
        );
    });
});
