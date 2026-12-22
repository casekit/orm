import { normaliseExpression } from "../normaliseExpression.js";
import type {
    ColumnSnapshot,
    ForeignKeySnapshot,
    GeneratedColumnSnapshot,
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

    // 2. Extensions
    ops.push(...diffExtensions(current.extensions, desired.extensions));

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

    // 6. Drop schemas (only schemas that no longer have any tables)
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

    // 1. Add plain columns. Generated columns wait until after the other
    // columns have been added and altered (step 7), as their expressions
    // may use them.
    const addedColumns = [...desiredColMap.values()].filter(
        (col) => !currentColMap.has(col.name),
    );
    for (const col of addedColumns.filter((col) => !col.generated)) {
        ops.push({ type: "addColumn", schema, table, column: col });
    }

    // A change to how a column is generated usually means dropping it and
    // adding it again.
    const recreatedColumns = [...desiredColMap.values()].filter((col) => {
        const currentCol = currentColMap.get(col.name);
        return currentCol && needsRecreate(currentCol, col);
    });
    const recreated = new Set(recreatedColumns.map((col) => col.name));

    // Dropping a column drops the primary key, foreign keys and unique
    // constraints that use it. Forget them, so that they're added back
    // below rather than dropped a second time.
    const touchesRecreated = (columns: string[]) =>
        columns.some((c) => recreated.has(c));
    for (const [key, fk] of currentFkMap) {
        if (touchesRecreated(fk.columns)) currentFkMap.delete(key);
    }
    // A unique index can also use the column only in its WHERE clause.
    // Matching that by name can give false positives, so those are also
    // dropped explicitly (DROP INDEX IF EXISTS, harmless if the column
    // drop already took them) before being added back.
    const invalidatedUcs: UniqueConstraintSnapshot[] = [];
    for (const [key, uc] of currentUcMap) {
        if (touchesRecreated(uc.columns)) {
            currentUcMap.delete(key);
        } else if ([...recreated].some((c) => mentionsColumn(uc.where, c))) {
            currentUcMap.delete(key);
            invalidatedUcs.push(uc);
        }
    }

    // 2. Drop foreign keys (before dropping columns they may reference)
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

    // 3. Drop unique constraints (before dropping columns they may reference)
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

    for (const uc of invalidatedUcs) {
        ops.push({
            type: "dropUniqueConstraint",
            schema,
            table,
            constraintName: uc.name,
        });
    }

    const alterations = [...desiredColMap.values()].flatMap((desiredCol) => {
        const currentCol = currentColMap.get(desiredCol.name);
        if (!currentCol || recreated.has(desiredCol.name)) return [];
        const changes = diffColumn(currentCol, desiredCol);
        if (!changes) return [];
        const column = desiredCol.name;
        return [
            { type: "alterColumn" as const, schema, table, column, changes },
        ];
    });

    // 4. Make generated columns plain. Postgres won't drop a column, or
    // change its type, while a generated column uses it, so this and step 5
    // come before any other change to a column.
    ops.push(...alterations.filter((op) => op.changes.generated));

    // 5. Drop generated columns that are going away or being recreated
    const earlyDrops = [...currentColMap.values()].filter(
        (col) =>
            recreated.has(col.name) ||
            (col.generated && !desiredColMap.has(col.name)),
    );
    for (const col of [
        ...earlyDrops.filter((col) => col.generated),
        ...earlyDrops.filter((col) => !col.generated),
    ]) {
        ops.push({
            type: "dropColumn",
            schema,
            table,
            column: col.name,
            ...(col.generated ? { generated: true } : {}),
            ...(recreated.has(col.name) ? { recreated: true } : {}),
        });
    }
    for (const col of recreatedColumns.filter((col) => !col.generated)) {
        ops.push({ type: "addColumn", schema, table, column: col });
    }

    // 6. Alter the other columns
    ops.push(...alterations.filter((op) => !op.changes.generated));

    // 7. Add generated columns, new or recreated
    for (const col of [...addedColumns, ...recreatedColumns]) {
        if (col.generated) {
            ops.push({ type: "addColumn", schema, table, column: col });
        }
    }

    // 8. Alter primary key. Step 5 has already dropped it if it used one of
    // the columns dropped there.
    const currentPrimaryKey = current.primaryKey.columns.some((c) =>
        earlyDrops.some((col) => col.name === c),
    )
        ? { name: null, columns: [] }
        : current.primaryKey;

    ops.push(
        ...diffPrimaryKey(schema, table, currentPrimaryKey, desired.primaryKey),
    );

    // 9. Drop plain columns
    for (const [name, col] of currentColMap) {
        if (!desiredColMap.has(name) && !col.generated) {
            ops.push({
                type: "dropColumn",
                schema,
                table,
                column: name,
            });
        }
    }

    // 10. Add or rename foreign keys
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

    // 11. Add or rename unique constraints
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

    return ops;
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

    // needsRecreate has already handled every other generation change.
    if (current.generated && !desired.generated) {
        changes.generated = { from: current.generated, to: null };
        hasChanges = true;
    }

    return hasChanges ? changes : null;
};

/**
 * Does a SQL condition mention the column, bare or quoted? May match a
 * string literal or another table's column of the same name.
 */
const mentionsColumn = (
    condition: string | null | undefined,
    column: string,
): boolean => {
    if (!condition) return false;
    const escaped = column.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^\\w"])"?${escaped}"?([^\\w"]|$)`).test(condition);
};

const sameGenerated = (
    a: GeneratedColumnSnapshot | null | undefined,
    b: GeneratedColumnSnapshot | null | undefined,
): boolean =>
    (a ?? null) === (b ?? null) ||
    (!!a &&
        !!b &&
        normaliseExpression(a.expression) ===
            normaliseExpression(b.expression) &&
        a.stored === b.stored);

/**
 * Does changing `current` into `desired` need the column dropped and added
 * again? That's any change to how it's generated, except a stored
 * generated column becoming a plain one: DROP EXPRESSION does that in
 * place and keeps the data.
 */
const needsRecreate = (
    current: ColumnSnapshot,
    desired: ColumnSnapshot,
): boolean => {
    if (sameGenerated(current.generated, desired.generated)) return false;
    return !(current.generated?.stored && !desired.generated);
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
