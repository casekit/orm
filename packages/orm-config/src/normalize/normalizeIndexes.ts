import { IndexDefinition, IndexFieldDefinition } from "@casekit/orm-schema";
import { SQLStatement } from "@casekit/sql";

import {
    NormalizedIndexColumn,
    NormalizedIndexDefinition,
} from "#types/NormalizedIndexDefinition.js";
import { PopulatedModelDefinition } from "#types/PopulatedModelDefinition.js";
import { getColumns } from "./getColumns.js";

// Postgres truncates identifiers longer than this, so a longer name would
// never match the pulled one and every generate would recreate the index.
const MAX_IDENTIFIER_BYTES = 63;

const METHOD = /^[a-z_][a-z0-9_]*$/;
const OPCLASS = /^[A-Za-z_][A-Za-z0-9_$]*(\.[A-Za-z_][A-Za-z0-9_$]*)?$/;

// Postgres ignores these names and uses the column type's default operator
// class instead, so do the same or every generate would recreate the index.
const OBSOLETE_OPCLASSES = new Set([
    "network_ops",
    "timespan_ops",
    "datetime_ops",
    "lztext_ops",
    "timestamp_ops",
    "bigbox_ops",
]);

const isTooLong = (identifier: string) =>
    new TextEncoder().encode(identifier).length > MAX_IDENTIFIER_BYTES;

const normalizeIndexColumn = (
    model: PopulatedModelDefinition,
    method: string,
    field: IndexFieldDefinition,
): NormalizedIndexColumn => {
    const definition = typeof field === "string" ? { field } : field;
    // Only btree supports ASC/DESC and NULLS FIRST/LAST; Postgres rejects
    // them for other methods
    if (method !== "btree" && (definition.order || definition.nulls)) {
        throw new Error(
            `Field "${definition.field}" in a ${method} index on model "${model.name}" has an order or nulls option, which only btree indexes support`,
        );
    }
    const [column] = getColumns(model, [definition.field]);
    const order = definition.order ?? "asc";
    // Postgres folds unquoted identifiers to lower case, and reports them
    // that way, so do the same or every generate would see a change
    const name = definition.opclass?.toLowerCase() ?? null;
    const opclass = name !== null && OBSOLETE_OPCLASSES.has(name) ? null : name;
    if (opclass !== null && !OPCLASS.test(opclass)) {
        throw new Error(
            `Invalid operator class "${opclass}" for field "${definition.field}" in an index on model "${model.name}"`,
        );
    }
    if (opclass?.split(".").some(isTooLong)) {
        throw new Error(
            `Operator class "${opclass}" for field "${definition.field}" in an index on model "${model.name}" is longer than ${MAX_IDENTIFIER_BYTES} bytes, so Postgres would truncate it. Use the truncated name.`,
        );
    }
    return {
        column: column!,
        order,
        nulls: definition.nulls ?? (order === "desc" ? "first" : "last"),
        opclass,
    };
};

const assertNoParameters = (
    model: PopulatedModelDefinition,
    name: string,
    part: string,
    statement: SQLStatement | null,
) => {
    if (statement && statement.values.length > 0) {
        throw new Error(
            `The ${part} of index "${name}" on model "${model.name}" has parameters. Index definitions are DDL, so write values into the SQL directly.`,
        );
    }
};

export const normalizeIndex = (
    model: PopulatedModelDefinition,
    index: IndexDefinition,
): NormalizedIndexDefinition => {
    const method = (index.using ?? "btree").toLowerCase();
    if (!METHOD.test(method)) {
        throw new Error(
            `Invalid index method "${index.using}" in model "${model.name}"`,
        );
    }

    if (isTooLong(method)) {
        throw new Error(
            `Index method "${index.using}" in model "${model.name}" is longer than ${MAX_IDENTIFIER_BYTES} bytes, so Postgres would truncate it. Use the truncated name.`,
        );
    }

    // The types make fields and expression exclusive and require a name
    // for an expression index, but check at runtime too for configs that
    // aren't type-checked.
    const definition: {
        name?: string;
        fields?: IndexFieldDefinition[];
        expression?: SQLStatement;
    } = index;

    let name: string;
    let columns: NormalizedIndexColumn[];
    let expression: SQLStatement | null;

    if (definition.expression) {
        if (definition.fields) {
            throw new Error(
                `Index "${definition.name}" on model "${model.name}" has both fields and an expression; use one or the other`,
            );
        }
        if (!definition.name) {
            throw new Error(
                `An expression index on model "${model.name}" has no name. Expression indexes must be named, because migrations identify them by name.`,
            );
        }
        if (!definition.expression.text.trim()) {
            throw new Error(
                `The expression of index "${definition.name}" on model "${model.name}" is empty`,
            );
        }
        name = definition.name;
        columns = [];
        expression = definition.expression;
    } else {
        if (!definition.fields || definition.fields.length === 0) {
            throw new Error(
                `An index on model "${model.name}" has no fields or expression`,
            );
        }
        columns = definition.fields.map((field) =>
            normalizeIndexColumn(model, method, field),
        );
        name =
            definition.name ??
            [model.table, ...columns.map((c) => c.column), "idx"].join("_");
        expression = null;
    }

    if (!name) {
        throw new Error(`An index on model "${model.name}" has an empty name`);
    }

    if (isTooLong(name)) {
        throw new Error(
            `Index name "${name}" on model "${model.name}" is longer than ${MAX_IDENTIFIER_BYTES} bytes, so Postgres would truncate it. Give the index a shorter name.`,
        );
    }

    // An empty condition is the same as none
    const where = index.where?.text.trim() ? index.where : null;
    assertNoParameters(model, name, "expression", expression);
    assertNoParameters(model, name, "where clause", where);

    return { name, method, columns, expression, where };
};

export const normalizeIndexes = (
    model: PopulatedModelDefinition,
): NormalizedIndexDefinition[] => {
    const indexes = model.indexes.map((index) => normalizeIndex(model, index));

    const names = new Set<string>();
    for (const index of indexes) {
        if (names.has(index.name)) {
            throw new Error(
                `Duplicate index name "${index.name}" in model "${model.name}"`,
            );
        }
        names.add(index.name);
    }

    return indexes;
};
