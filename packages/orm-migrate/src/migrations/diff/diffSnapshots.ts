import type {
    ColumnSnapshot,
    ForeignKeySnapshot,
    IndexColumnSnapshot,
    IndexSnapshot,
    PrimaryKeySnapshot,
    SchemaSnapshot,
    TableSnapshot,
    UniqueConstraintSnapshot,
} from "../types.js";
import type { ColumnChanges, SchemaDiffOperation } from "./types.js";

/**
 * Diff two schema snapshots and return the operations needed
 * to transform `current` (the database) into `desired` (the config).
 *
 * Operations are returned in a safe execution order.
 */
export const diffSnapshots = (
    current: SchemaSnapshot,
    desired: SchemaSnapshot,
): SchemaDiffOperation[] => {
    const ops: SchemaDiffOperation[] = [];

    // 1. Schemas
    ops.push(...diffSchemas(current.schemas, desired.schemas));

    // 2. New extensions
    const extensionOps = diffExtensions(current.extensions, desired.extensions);
    ops.push(...extensionOps.filter((op) => op.type !== "dropExtension"));

    // Build lookup maps for tables
    const currentTables = new Map(
        current.tables.map((t) => [`${t.schema}.${t.name}`, t]),
    );
    const desiredTables = new Map(
        desired.tables.map((t) => [`${t.schema}.${t.name}`, t]),
    );

    // 3. New tables (create entire table)
    for (const [key, table] of desiredTables) {
        if (!currentTables.has(key)) {
            ops.push({ type: "createTable", table });
        }
    }

    // 4. Modified tables (diff columns, constraints)
    for (const [key, desiredTable] of desiredTables) {
        const currentTable = currentTables.get(key);
        if (currentTable) {
            ops.push(...diffTable(currentTable, desiredTable));
        }
    }

    // 4b. Indexes on new tables. createTable only creates the table itself.
    for (const [key, table] of desiredTables) {
        if (!currentTables.has(key)) {
            for (const index of table.indexes) {
                ops.push({
                    type: "createIndex",
                    schema: table.schema,
                    table: table.name,
                    index,
                });
            }
        }
    }

    // 5. Dropped tables
    for (const [key, table] of currentTables) {
        if (!desiredTables.has(key)) {
            ops.push({
                type: "dropTable",
                schema: table.schema,
                table: table.name,
            });
        }
    }

    // 6. Dropped extensions, once no index or column depends on them
    ops.push(...extensionOps.filter((op) => op.type === "dropExtension"));

    // 7. Drop schemas (only schemas that no longer have any tables)
    // Schemas are dropped last
    for (const schema of current.schemas) {
        if (!desired.schemas.includes(schema)) {
            ops.push({ type: "dropSchema", schema });
        }
    }

    return ops;
};

const diffSchemas = (
    current: string[],
    desired: string[],
): SchemaDiffOperation[] => {
    const ops: SchemaDiffOperation[] = [];
    for (const schema of desired) {
        if (!current.includes(schema)) {
            ops.push({ type: "createSchema", schema });
        }
    }
    // Schema drops are handled at the top level after table drops
    return ops;
};

const diffExtensions = (
    current: SchemaSnapshot["extensions"],
    desired: SchemaSnapshot["extensions"],
): SchemaDiffOperation[] => {
    const ops: SchemaDiffOperation[] = [];
    const currentSet = new Set(current.map((e) => `${e.schema}.${e.name}`));
    const desiredSet = new Set(desired.map((e) => `${e.schema}.${e.name}`));

    for (const ext of desired) {
        if (!currentSet.has(`${ext.schema}.${ext.name}`)) {
            ops.push({
                type: "createExtension",
                name: ext.name,
                schema: ext.schema,
            });
        }
    }
    for (const ext of current) {
        if (!desiredSet.has(`${ext.schema}.${ext.name}`)) {
            ops.push({
                type: "dropExtension",
                name: ext.name,
                schema: ext.schema,
            });
        }
    }
    return ops;
};

const diffTable = (
    current: TableSnapshot,
    desired: TableSnapshot,
): SchemaDiffOperation[] => {
    const ops: SchemaDiffOperation[] = [];
    const { schema, name: table } = desired;

    const currentColMap = new Map(current.columns.map((c) => [c.name, c]));
    const desiredColMap = new Map(desired.columns.map((c) => [c.name, c]));

    const currentFkMap = new Map(
        current.foreignKeys.map((fk) => [foreignKeyContentKey(fk), fk]),
    );
    const desiredFkMap = new Map(
        desired.foreignKeys.map((fk) => [foreignKeyContentKey(fk), fk]),
    );

    const currentUcMap = new Map(
        current.uniqueConstraints.map((uc) => [
            uniqueConstraintContentKey(uc),
            uc,
        ]),
    );
    const desiredUcMap = new Map(
        desired.uniqueConstraints.map((uc) => [
            uniqueConstraintContentKey(uc),
            uc,
        ]),
    );

    // 0. Drop indexes that are gone or have changed. This comes before
    // altering columns, since a type change rebuilds the table's indexes
    // and fails if an index's operator class doesn't suit the new type,
    // and before dropping columns, which would drop the index with them.
    const droppedColumns = new Set(
        [...currentColMap.keys()].filter((name) => !desiredColMap.has(name)),
    );
    const indexOps = diffIndexes(
        current.indexes,
        desired.indexes,
        droppedColumns,
    );
    for (const indexName of indexOps.drop) {
        ops.push({ type: "dropIndex", schema, table, indexName });
    }

    // 1. Add columns
    for (const [name, col] of desiredColMap) {
        if (!currentColMap.has(name)) {
            ops.push({ type: "addColumn", schema, table, column: col });
        }
    }

    // 2. Alter columns
    for (const [name, desiredCol] of desiredColMap) {
        const currentCol = currentColMap.get(name);
        if (currentCol) {
            const changes = diffColumn(currentCol, desiredCol);
            if (changes) {
                ops.push({
                    type: "alterColumn",
                    schema,
                    table,
                    column: name,
                    changes,
                });
            }
        }
    }

    // 3. Alter primary key
    ops.push(
        ...diffPrimaryKey(
            schema,
            table,
            current.primaryKey,
            desired.primaryKey,
        ),
    );

    // 4. Drop foreign keys (before dropping columns they may reference)
    // Constraints are matched by content, not by name - if the content exists in both, keep it
    for (const [contentKey, currentFk] of currentFkMap) {
        if (!desiredFkMap.has(contentKey)) {
            ops.push({
                type: "dropForeignKey",
                schema,
                table,
                constraintName: currentFk.name,
            });
        }
    }

    // 5. Drop unique constraints (before dropping columns they may reference)
    // Constraints are matched by content, not by name - if the content exists in both, keep it
    for (const [contentKey, currentUc] of currentUcMap) {
        if (!desiredUcMap.has(contentKey)) {
            ops.push({
                type: "dropUniqueConstraint",
                schema,
                table,
                constraintName: currentUc.name,
            });
        }
    }

    // 6. Drop columns
    for (const [name] of currentColMap) {
        if (!desiredColMap.has(name)) {
            ops.push({ type: "dropColumn", schema, table, column: name });
        }
    }

    // 7. Add or rename foreign keys
    for (const [contentKey, desiredFk] of desiredFkMap) {
        const currentFk = currentFkMap.get(contentKey);
        if (!currentFk) {
            // Content doesn't exist - add new constraint
            ops.push({
                type: "addForeignKey",
                schema,
                table,
                foreignKey: desiredFk,
            });
        } else if (currentFk.name !== desiredFk.name) {
            // Content matches but name differs - rename
            ops.push({
                type: "renameForeignKey",
                schema,
                table,
                oldName: currentFk.name,
                newName: desiredFk.name,
            });
        }
    }

    // 8. Add or rename unique constraints
    for (const [contentKey, desiredUc] of desiredUcMap) {
        const currentUc = currentUcMap.get(contentKey);
        if (!currentUc) {
            // Content doesn't exist - add new constraint
            ops.push({
                type: "addUniqueConstraint",
                schema,
                table,
                constraint: desiredUc,
            });
        } else if (currentUc.name !== desiredUc.name) {
            // Content matches but name differs - rename
            ops.push({
                type: "renameUniqueConstraint",
                schema,
                table,
                oldName: currentUc.name,
                newName: desiredUc.name,
            });
        }
    }

    // 9. Rename and create indexes
    for (const { oldName, newName } of indexOps.rename) {
        ops.push({ type: "renameIndex", schema, table, oldName, newName });
    }
    for (const index of indexOps.create) {
        ops.push({ type: "createIndex", schema, table, index });
    }

    return ops;
};

/**
 * Work out which indexes to drop, rename and create.
 *
 * Indexes are identified by name. Postgres rewrites expressions and
 * predicates when it stores them, so these are only compared for
 * presence: changing an expression index's expression, or a partial
 * index's predicate, needs a new name too. Everything else (method,
 * columns, order, nulls, operator classes) is compared exactly, and a
 * change drops and recreates the index.
 *
 * An index whose name has gone, and a new one with the same plain-column
 * definition, is a rename. An invalid index (left by a failed CREATE INDEX
 * CONCURRENTLY) is never a match, so it's dropped and rebuilt. Nor is one
 * that INCLUDEs a column being dropped, as Postgres would drop it as well.
 */
const diffIndexes = (
    current: IndexSnapshot[],
    desired: IndexSnapshot[],
    droppedColumns: Set<string>,
): {
    drop: string[];
    rename: { oldName: string; newName: string }[];
    create: IndexSnapshot[];
} => {
    const currentByName = new Map(current.map((i) => [i.name, i]));
    const desiredByName = new Map(desired.map((i) => [i.name, i]));

    const canKeep = (existing: IndexSnapshot, index: IndexSnapshot) =>
        sameIndex(existing, index) &&
        !existing.include?.some((column) => droppedColumns.has(column));

    const drop: string[] = [];
    const rename: { oldName: string; newName: string }[] = [];
    const create: IndexSnapshot[] = [];

    // Indexes whose name is in the DB but not the config: candidates for
    // a rename, otherwise dropped
    const unmatched = current.filter((i) => !desiredByName.has(i.name));

    for (const index of desired) {
        const existing = currentByName.get(index.name);
        if (existing) {
            if (!canKeep(existing, index)) {
                drop.push(existing.name);
                create.push(index);
            }
            continue;
        }

        const renamed = unmatched.findIndex(
            (candidate) =>
                candidate.expression === null &&
                index.expression === null &&
                (candidate.where ?? "") === (index.where ?? "") &&
                canKeep(candidate, index),
        );
        if (renamed >= 0) {
            const [candidate] = unmatched.splice(renamed, 1);
            rename.push({ oldName: candidate!.name, newName: index.name });
        } else {
            create.push(index);
        }
    }

    drop.push(...unmatched.map((i) => i.name));

    return { drop, rename, create };
};

/**
 * Compare two indexes as far as we can reliably: see diffIndexes.
 *
 * If the desired index is an expression index, its key list is only
 * compared for presence. It may still be a plain column with an operator
 * class (`title gin_trgm_ops`), which Postgres reports as a column index.
 */
const sameIndex = (current: IndexSnapshot, desired: IndexSnapshot): boolean => {
    if (current.invalid) return false;
    if (current.method !== desired.method) return false;
    if ((current.where === null) !== (desired.where === null)) return false;
    if (desired.expression !== null) return true;
    if (current.expression !== null) return false;
    return (
        current.columns.length === desired.columns.length &&
        current.columns.every((col, i) => {
            const other = desired.columns[i]!;
            return (
                col.column === other.column &&
                col.order === other.order &&
                col.nulls === other.nulls &&
                sameOpclass(col, other)
            );
        })
    );
};

/**
 * Operator classes match if they have the same name, or if one is left to
 * the default and the other names the default explicitly. Schemas are only
 * compared if both names have one, as pull leaves out those on the search
 * path.
 */
const sameOpclass = (a: IndexColumnSnapshot, b: IndexColumnSnapshot): boolean =>
    sameName(a.opclass, b.opclass) ||
    sameName(
        a.opclass ?? a.defaultOpclass ?? null,
        b.opclass ?? b.defaultOpclass ?? null,
    );

const sameName = (a: string | null, b: string | null): boolean => {
    if (a === null || b === null) return a === b;
    if (a.includes(".") && b.includes(".")) return a === b;
    return a.split(".").at(-1) === b.split(".").at(-1);
};

const diffColumn = (
    current: ColumnSnapshot,
    desired: ColumnSnapshot,
): ColumnChanges | null => {
    const changes: ColumnChanges = {};
    let hasChanges = false;

    if (current.type !== desired.type) {
        changes.type = { from: current.type, to: desired.type };
        hasChanges = true;
    }

    if (current.nullable !== desired.nullable) {
        changes.nullable = { from: current.nullable, to: desired.nullable };
        hasChanges = true;
    }

    if (current.default !== desired.default) {
        changes.default = { from: current.default, to: desired.default };
        hasChanges = true;
    }

    return hasChanges ? changes : null;
};

const diffPrimaryKey = (
    schema: string,
    table: string,
    current: PrimaryKeySnapshot,
    desired: PrimaryKeySnapshot,
): SchemaDiffOperation[] => {
    // Compare columns in order - PK column order is semantically significant
    if (current.columns.join(",") === desired.columns.join(",")) {
        return [];
    }

    // Only emit if both are non-empty (actual change) or one is empty (add/remove)
    if (desired.columns.length === 0 && current.columns.length === 0) {
        return [];
    }

    return [
        {
            type: "alterPrimaryKey",
            schema,
            table,
            oldConstraintName: current.name,
            oldColumns: current.columns,
            newColumns: desired.columns,
        },
    ];
};

/**
 * Generate a content-based key for a foreign key constraint.
 * This allows matching constraints by their actual definition rather than name.
 */
const foreignKeyContentKey = (fk: ForeignKeySnapshot): string => {
    return [
        fk.columns.join(","),
        fk.referencesSchema,
        fk.referencesTable,
        fk.referencesColumns.join(","),
        fk.onDelete ?? "",
        fk.onUpdate ?? "",
    ].join("|");
};

/**
 * Generate a content-based key for a unique constraint.
 * This allows matching constraints by their actual definition rather than name.
 */
const uniqueConstraintContentKey = (uc: UniqueConstraintSnapshot): string => {
    return [
        uc.columns.join(","),
        uc.nullsNotDistinct ?? false,
        (uc.where ?? "").trim(),
    ].join("|");
};
