import { camelCase } from "es-toolkit/string";

import {
    type Index,
    type Table,
    firstParenthesised,
    stripOuterParens,
} from "@casekit/orm-migrate";

/**
 * The key list of an index definition, e.g. "lower(title), id DESC" from
 * "CREATE INDEX x ON s.t USING btree (lower(title), id DESC) WHERE ...".
 */
export const indexKeyList = (index: Index): string => {
    const keyList = firstParenthesised(index.definition);
    if (keyList === null) {
        throw new Error(
            `Can't find the key list in index definition: ${index.definition}`,
        );
    }
    return keyList;
};

const sqlTemplate = (text: string) =>
    `sql\`${text.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${")}\``;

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
        parts.push(`where: ${sqlTemplate(stripOuterParens(index.where))}`);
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
