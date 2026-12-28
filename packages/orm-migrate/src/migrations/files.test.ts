import { createHash } from "crypto";
import { mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { migrationChecksum, readMigrationFiles } from "./files.js";

describe("migrationChecksum", () => {
    test("is the hex SHA-256 of the SQL", () => {
        const sql = "CREATE TABLE foo (id int);\n";
        expect(migrationChecksum(sql)).toBe(
            createHash("sha256").update(sql).digest("hex"),
        );
    });

    test("changes when the SQL changes, even by whitespace", () => {
        expect(migrationChecksum("SELECT 1;")).not.toBe(
            migrationChecksum("SELECT 1;\n"),
        );
    });
});

describe("readMigrationFiles", () => {
    let dir: string;

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), "orm-migrate-files-"));
    });

    afterEach(() => {
        rmSync(dir, { recursive: true, force: true });
    });

    test("returns an empty list if the directory doesn't exist", () => {
        expect(readMigrationFiles(join(dir, "missing"))).toEqual([]);
    });

    test("reads .sql files in filename order, with name, path, sql and checksum", () => {
        writeFileSync(join(dir, "20250102000000-add-posts.sql"), "B;");
        writeFileSync(join(dir, "20250101000000-create-users.sql"), "A;");
        writeFileSync(join(dir, "README.md"), "not a migration");
        writeFileSync(join(dir, "notes.sql.bak"), "not a migration");

        expect(readMigrationFiles(dir)).toEqual([
            {
                name: "20250101000000-create-users",
                path: join(dir, "20250101000000-create-users.sql"),
                sql: "A;",
                checksum: migrationChecksum("A;"),
            },
            {
                name: "20250102000000-add-posts",
                path: join(dir, "20250102000000-add-posts.sql"),
                sql: "B;",
                checksum: migrationChecksum("B;"),
            },
        ]);
    });
});
