import { mkdirSync, writeFileSync } from "fs";
import { join } from "path";

/**
 * Generate a timestamped migration filename.
 * Format: YYYYMMDDHHMMSS-description.sql
 */
export const generateMigrationFilename = (description: string): string => {
    // toISOString() returns UTC in ISO 8601 format which sorts alphabetically
    const timestamp = new Date()
        .toISOString()
        .replace(/[-:T.Z]/g, "")
        .slice(0, 14);

    const slug = description
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");

    return `${timestamp}-${slug}.sql`;
};

/**
 * Write a migration file to the migrations directory.
 * Creates the directory if it doesn't exist.
 * Returns the full path of the written file.
 */
export const writeMigrationFile = (
    migrationsPath: string,
    filename: string,
    content: string,
): string => {
    mkdirSync(migrationsPath, { recursive: true });
    const filePath = join(migrationsPath, filename);
    writeFileSync(filePath, content, "utf-8");
    return filePath;
};
