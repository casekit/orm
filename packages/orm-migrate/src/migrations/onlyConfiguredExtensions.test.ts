import { describe, expect, test } from "vitest";

import { onlyConfiguredExtensions } from "./onlyConfiguredExtensions.js";
import type { SchemaSnapshot } from "./types.js";

const snapshot = (extensions: string[]): SchemaSnapshot => ({
    schemas: ["app"],
    extensions: extensions.map((name) => ({ name, schema: "app" })),
    tables: [],
});

describe("onlyConfiguredExtensions", () => {
    test("keeps only extensions that the config lists", () => {
        const result = onlyConfiguredExtensions(
            snapshot(["citext", "pg_trgm", "vector"]),
            snapshot(["pg_trgm"]),
        );
        expect(result.extensions).toEqual([{ name: "pg_trgm", schema: "app" }]);
    });

    test("matches by name only, whatever schema the extension is in", () => {
        const result = onlyConfiguredExtensions(
            {
                ...snapshot([]),
                extensions: [
                    { name: "pg_trgm", schema: "public" },
                    { name: "citext", schema: "public" },
                ],
            },
            snapshot(["pg_trgm"]),
        );
        expect(result.extensions).toEqual([
            { name: "pg_trgm", schema: "public" },
        ]);
    });

    test("leaves the rest of the snapshot as it is", () => {
        const current = snapshot(["citext"]);
        const result = onlyConfiguredExtensions(current, snapshot([]));
        expect(result).toEqual({ ...current, extensions: [] });
    });
});
