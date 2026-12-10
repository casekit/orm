import { expect, test, vi } from "vitest";

// sql-formatter (and its nearley parser) is the largest thing in a bundle
// that uses @casekit/sql, so the main entry point must not load it. It is
// only for @casekit/sql/pretty.
vi.mock("sql-formatter", () => {
    throw new Error("sql-formatter was loaded by the main entry point");
});

test("the main entry point doesn't load sql-formatter", async () => {
    const mod = await import("./index.js");
    expect(mod.sql`SELECT 1`.text).toBe("SELECT 1");
});
