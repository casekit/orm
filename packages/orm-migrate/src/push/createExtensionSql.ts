import { SQLStatement, sql } from "@casekit/orm";

/**
 * Create an extension in the given schema, or, if schema is null, wherever
 * PostgreSQL puts it by default (the schema in the extension's control
 * file, otherwise the first schema on the search_path).
 */
export const createExtensionsSql = (
    schema: string | null,
    extension: string,
): SQLStatement => {
    return schema === null
        ? sql`CREATE EXTENSION IF NOT EXISTS ${sql.ident(extension)};`
        : sql`CREATE EXTENSION IF NOT EXISTS ${sql.ident(extension)} SCHEMA ${sql.ident(schema)};`;
};
