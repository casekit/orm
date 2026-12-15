import { camelCase } from "es-toolkit/string";

import type { Index, Table } from "@casekit/orm-migrate";

/**
 * The key list of an index definition: the text between the parentheses
 * after `USING method`, e.g. "lower(title), id DESC" from
 * "CREATE INDEX x ON s.t USING btree (lower(title), id DESC) WHERE ...".
 */
export const indexKeyList = (index: Index): string => {
    const marker = ` USING ${index.method} (`;
    const start = index.definition.indexOf(marker);
    if (start < 0) {
        throw new Error(
            `Can't find the key list in index definition: ${index.definition}`,
        );
    }
    const open = start + marker.length - 1;
    let depth = 0;
    let quote: string | null = null;
    for (let i = open; i < index.definition.length; i++) {
        const char = index.definition[i];
        if (quote) {
            if (char === quote) quote = null;
        } else if (char === "'" || char === '"') {
            quote = char;
        } else if (char === "(") {
            depth++;
        } else if (char === ")" && --depth === 0) {
            return index.definition.slice(open + 1, i);
        }
    }
    throw new Error(
        `Unbalanced parentheses in index definition: ${index.definition}`,
    );
};

const sqlTemplate = (text: string) =>
    `sql\`${text.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${")}\``;

/**
 * Postgres wraps an index predicate in parentheses; drop them if they
 * wrap the whole thing.
 */
const unwrap = (expression: string): string => {
    if (!expression.startsWith("(") || !expression.endsWith(")")) {
        return expression;
    }
    let depth = 0;
    for (let i = 0; i < expression.length; i++) {
        if (expression[i] === "(") depth++;
        else if (expression[i] === ")") depth--;
        if (depth === 0 && i < expression.length - 1) return expression;
    }
    return expression.slice(1, -1);
};

const renderIndex = (table: Table, index: Index): string => {
    const parts: string[] = [];
    const isExpression = index.columns.some((c) => c.column === null);

    const defaultName = [
        table.name,
        ...index.columns.map((c) => c.column),
        "idx",
    ].join("_");
    if (isExpression || index.name !== defaultName) {
        parts.push(`name: ${JSON.stringify(index.name)}`);
    }

    if (index.method !== "btree") {
        parts.push(`using: ${JSON.stringify(index.method)}`);
    }

    if (isExpression) {
        parts.push(`expression: ${sqlTemplate(indexKeyList(index))}`);
    } else {
        const fields = index.columns.map((c) => {
            const field = JSON.stringify(camelCase(c.column!));
            const options: string[] = [];
            if (c.order === "desc") options.push(`order: "desc"`);
            if (c.nulls !== (c.order === "desc" ? "first" : "last")) {
                options.push(`nulls: "${c.nulls}"`);
            }
            if (c.opclass)
                options.push(`opclass: ${JSON.stringify(c.opclass)}`);
            return options.length > 0
                ? `{ field: ${field}, ${options.join(", ")} }`
                : field;
        });
        parts.push(`fields: [${fields.join(", ")}]`);
    }

    if (index.where) {
        parts.push(`where: ${sqlTemplate(unwrap(index.where))}`);
    }

    return `{ ${parts.join(", ")} }`;
};

/**
 * Render a model's `indexes` section, or an empty string if it has none.
 */
export const renderIndexes = (table: Table): string => {
    if (table.indexes.length === 0) return "";
    const indexes = table.indexes.map((index) => renderIndex(table, index));
    return `\n    indexes: [\n        ${indexes.join(",\n        ")}\n    ],`;
};
