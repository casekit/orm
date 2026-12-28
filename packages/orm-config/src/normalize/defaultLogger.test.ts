import { afterEach, describe, expect, test, vi } from "vitest";

import { defaultLogger } from "./defaultLogger.js";

describe("defaultLogger", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    test("drops debug and info, so queries aren't written to stdout", () => {
        const debug = vi.spyOn(console, "debug").mockImplementation(vi.fn());
        const info = vi.spyOn(console, "info").mockImplementation(vi.fn());
        const log = vi.spyOn(console, "log").mockImplementation(vi.fn());

        defaultLogger.debug("Executing findMany", {
            sql: "SELECT 1",
            values: ["someone@example.com"],
        });
        defaultLogger.info("Executing findMany", {
            sql: "SELECT 1",
            values: ["someone@example.com"],
        });

        expect(debug).not.toHaveBeenCalled();
        expect(info).not.toHaveBeenCalled();
        expect(log).not.toHaveBeenCalled();
    });

    test("writes warnings to console.warn", () => {
        const warn = vi.spyOn(console, "warn").mockImplementation(vi.fn());

        defaultLogger.warn("Something odd", { detail: "here" });

        expect(warn).toHaveBeenCalledWith("Something odd");
        expect(warn).toHaveBeenCalledWith("detail: here");
    });

    test("writes errors to console.error, passing Error objects through", () => {
        const error = vi.spyOn(console, "error").mockImplementation(vi.fn());
        const e = new Error("boom");

        defaultLogger.error("Error running query", e, null, undefined);

        expect(error).toHaveBeenCalledWith("Error running query");
        expect(error).toHaveBeenCalledWith(e);
        expect(error).toHaveBeenCalledTimes(2);
    });
});
