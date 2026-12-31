import type { SchemaDiffOperation } from "../diff/types.js";
import { isSafeCast } from "./safeCasts.js";
import type { SafetyWarning } from "./types.js";

/**
 * Analyse a list of schema diff operations and return warnings
 * for operations that may be unsafe or require caution.
 *
 * Inspired by the strong_migrations Ruby gem.
 */
export const checkSafety = (ops: SchemaDiffOperation[]): SafetyWarning[] => {
    const warnings: SafetyWarning[] = [];

    // The warning for dropping a recreated column covers adding it back
    const recreated = new Set<string>();

    for (const op of ops) {
        if (op.type === "dropColumn" && op.recreated) {
            recreated.add(columnKey(op, op.column));
        }
        if (
            op.type === "addColumn" &&
            recreated.has(columnKey(op, op.column.name))
        ) {
            continue;
        }
        warnings.push(...checkOperation(op));
    }

    return warnings;
};

const columnKey = (op: { schema: string; table: string }, column: string) =>
    JSON.stringify([op.schema, op.table, column]);

const checkOperation = (op: SchemaDiffOperation): SafetyWarning[] => {
    switch (op.type) {
        case "dropTable":
            return [
                {
                    level: "unsafe",
                    operation: op,
                    message: `Dropping table "${op.schema}"."${op.table}" will cause permanent data loss.`,
                    suggestion:
                        "Ensure all data has been migrated before dropping. Consider renaming the table first to verify nothing depends on it.",
                },
            ];

        case "addColumn":
            if (!op.column.generated) return [];
            if (!op.column.generated.stored) {
                // A virtual generated column is computed when it's read, so
                // adding one only looks at the rows to check for nulls
                if (op.column.nullable) return [];
                return [
                    {
                        level: "cautious",
                        operation: op,
                        message: `Adding NOT NULL virtual generated column "${op.column.name}" to "${op.schema}"."${op.table}" will scan the entire table while holding a lock, blocking reads and writes.`,
                        suggestion:
                            "For large tables, consider making the column nullable, which needs no scan.",
                    },
                ];
            }
            return [
                {
                    level: "cautious",
                    operation: op,
                    message: `Adding stored generated column "${op.column.name}" to "${op.schema}"."${op.table}" will rewrite the entire table, blocking reads and writes.`,
                    suggestion:
                        "For large tables, consider a virtual generated column (PostgreSQL 18+), or a plain column that a trigger keeps up to date and that you backfill in batches.",
                },
            ];

        case "dropColumn":
            if (op.recreated) {
                return [
                    {
                        level: "unsafe",
                        operation: op,
                        message: `Changing how column "${op.column}" in "${op.schema}"."${op.table}" is generated means dropping and re-adding it. This rewrites the table while holding a lock, and drops every index and constraint on the column: casekit adds back the ones it manages, but not any others.`,
                        suggestion:
                            "On PostgreSQL 17+, for a stored column whose expression changed, you can instead hand-edit the migration to ALTER COLUMN ... SET EXPRESSION AS (...), which keeps the column's indexes and constraints. Either way, recreate any hand-written indexes on the column.",
                    },
                ];
            }
            return [
                {
                    level: "unsafe",
                    operation: op,
                    message: `Dropping column "${op.column}" from "${op.schema}"."${op.table}" may cause errors if application code still references it.`,
                    suggestion:
                        "Deploy code changes that stop using this column first, then drop it in a subsequent migration.",
                },
            ];

        case "dropSchema":
            return [
                {
                    level: "unsafe",
                    operation: op,
                    message: `Dropping schema "${op.schema}" will remove all objects within it.`,
                    suggestion:
                        "Ensure all tables have been migrated out of this schema first.",
                },
            ];

        case "alterColumn":
            return checkAlterColumn(op);

        case "addForeignKey":
            return [
                {
                    level: "cautious",
                    operation: op,
                    message: `Adding foreign key "${op.foreignKey.name}" on "${op.schema}"."${op.table}" will validate all existing rows while holding a lock, blocking writes.`,
                    suggestion:
                        "For large tables, consider adding the constraint with NOT VALID first, then validating in a separate step.",
                },
            ];

        case "addUniqueConstraint":
            return [
                {
                    level: "cautious",
                    operation: op,
                    message: `Adding unique constraint "${op.constraint.name}" on "${op.schema}"."${op.table}" will block writes while the index is built.`,
                    suggestion:
                        "For large tables, consider using CREATE INDEX CONCURRENTLY in a non-transactional migration instead.",
                },
            ];

        default:
            return [];
    }
};

const checkAlterColumn = (
    op: Extract<SchemaDiffOperation, { type: "alterColumn" }>,
): SafetyWarning[] => {
    const warnings: SafetyWarning[] = [];

    // Type change
    if (op.changes.type) {
        if (!isSafeCast(op.changes.type.from, op.changes.type.to)) {
            warnings.push({
                level: "unsafe",
                operation: op,
                message: `Changing type of "${op.column}" in "${op.schema}"."${op.table}" from ${op.changes.type.from} to ${op.changes.type.to} may rewrite the entire table, blocking reads and writes.`,
                suggestion:
                    "Consider adding a new column with the desired type, migrating data, then dropping the old column.",
            });
        }
    }

    // Setting NOT NULL on an existing column
    if (op.changes.nullable && !op.changes.nullable.to) {
        warnings.push({
            level: "cautious",
            operation: op,
            message: `Setting NOT NULL on "${op.column}" in "${op.schema}"."${op.table}" will scan the entire table while holding a lock.`,
            suggestion:
                "For large tables, consider adding a CHECK constraint with NOT VALID first, validating it separately, then setting NOT NULL (PostgreSQL 12+ can leverage the validated check constraint).",
        });
    }

    return warnings;
};
