import { createHash } from "crypto";
import { existsSync, readFileSync, readdirSync } from "fs";
import { join } from "path";

import type { Migration } from "./run.js";

export interface MigrationFile extends Migration {
    path: string;
}

/**
 * The checksum recorded for a migration in the tracking table: the
 * SHA-256 of its SQL, hex-encoded. `migrate.run` refuses to continue if
 * an applied migration's SQL no longer matches, so anything that builds
 * `Migration` objects itself must use this.
 */
export const migrationChecksum = (sql: string): string =>
    createHash("sha256").update(sql).digest("hex");

/**
 * Read the `.sql` files in a migrations directory, sorted by filename,
 * ready to pass to `migrate.run`. This is what `orm db migrate` uses, so
 * names and checksums match migrations applied by the CLI.
 *
 * Returns an empty list if the directory doesn't exist.
 */
export const readMigrationFiles = (migrationsPath: string): MigrationFile[] => {
    if (!existsSync(migrationsPath)) {
        return [];
    }

    return readdirSync(migrationsPath)
        .filter((f) => f.endsWith(".sql"))
        .sort()
        .map((file) => {
            const path = join(migrationsPath, file);
            const sql = readFileSync(path, "utf-8");
            return {
                name: file.replace(/\.sql$/, ""),
                path,
                sql,
                checksum: migrationChecksum(sql),
            };
        });
};
