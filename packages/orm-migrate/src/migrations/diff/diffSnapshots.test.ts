import { describe, expect, test } from "vitest";

import type { IndexSnapshot, SchemaSnapshot, TableSnapshot } from "../types.js";
import { diffSnapshots } from "./diffSnapshots.js";

const emptySnapshot: SchemaSnapshot = {
    schemas: [],
    extensions: [],
    tables: [],
};

const makeTable = (
    overrides: Partial<Omit<TableSnapshot, "primaryKey">> & {
        name: string;
        primaryKey?: string[];
    },
): TableSnapshot => {
    const { primaryKey: pkColumns, ...rest } = overrides;
    return {
        schema: "app",
        columns: [],
        primaryKey: {
            name: pkColumns?.length ? `${overrides.name}_pkey` : null,
            columns: pkColumns ?? [],
        },
        foreignKeys: [],
        indexes: [],
        uniqueConstraints: [],
        ...rest,
    };
};

const textColumn = (name: string) => ({
    name,
    type: "text",
    nullable: false,
    default: null,
});

const indexColumn = (
    column: string,
    overrides: Partial<IndexSnapshot["columns"][number]> = {},
) => ({
    column,
    order: "asc" as const,
    nulls: "last" as const,
    opclass: null,
    ...overrides,
});

const makeIndex = (
    overrides: Partial<IndexSnapshot> & { name: string },
): IndexSnapshot => ({
    method: "btree",
    columns: [indexColumn("title")],
    expression: null,
    where: null,
    ...overrides,
});

const withIndexes = (
    indexes: IndexSnapshot[],
    columns = ["id", "title", "author_id"],
): SchemaSnapshot => ({
    schemas: ["app"],
    extensions: [],
    tables: [
        makeTable({
            name: "posts",
            columns: columns.map(textColumn),
            primaryKey: ["id"],
            indexes,
        }),
    ],
});

describe("diffSnapshots", () => {
    test("returns no operations when snapshots are identical", () => {
        const snapshot: SchemaSnapshot = {
            schemas: ["app"],
            extensions: [{ name: "uuid-ossp", schema: "app" }],
            tables: [
                makeTable({
                    name: "users",
                    columns: [
                        {
                            name: "id",
                            type: "serial",
                            nullable: false,
                            default: null,
                        },
                    ],
                    primaryKey: ["id"],
                }),
            ],
        };

        const ops = diffSnapshots(snapshot, snapshot);
        expect(ops).toEqual([]);
    });

    describe("schemas", () => {
        test("detects added schema", () => {
            const current = emptySnapshot;
            const desired: SchemaSnapshot = {
                ...emptySnapshot,
                schemas: ["app"],
            };

            const ops = diffSnapshots(current, desired);
            expect(ops).toContainEqual({
                type: "createSchema",
                schema: "app",
            });
        });

        test("detects removed schema", () => {
            const current: SchemaSnapshot = {
                ...emptySnapshot,
                schemas: ["app"],
            };
            const desired = emptySnapshot;

            const ops = diffSnapshots(current, desired);
            expect(ops).toContainEqual({
                type: "dropSchema",
                schema: "app",
            });
        });
    });

    describe("extensions", () => {
        test("detects added extension", () => {
            const current: SchemaSnapshot = {
                ...emptySnapshot,
                schemas: ["app"],
            };
            const desired: SchemaSnapshot = {
                ...emptySnapshot,
                schemas: ["app"],
                extensions: [{ name: "uuid-ossp", schema: "app" }],
            };

            const ops = diffSnapshots(current, desired);
            expect(ops).toContainEqual({
                type: "createExtension",
                name: "uuid-ossp",
                schema: "app",
            });
        });

        test("detects removed extension", () => {
            const current: SchemaSnapshot = {
                ...emptySnapshot,
                schemas: ["app"],
                extensions: [{ name: "uuid-ossp", schema: "app" }],
            };
            const desired: SchemaSnapshot = {
                ...emptySnapshot,
                schemas: ["app"],
            };

            const ops = diffSnapshots(current, desired);
            expect(ops).toContainEqual({
                type: "dropExtension",
                name: "uuid-ossp",
                schema: "app",
            });
        });
    });

    describe("tables", () => {
        test("detects new table", () => {
            const current: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [],
            };
            const desired: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [
                    makeTable({
                        name: "users",
                        columns: [
                            {
                                name: "id",
                                type: "serial",
                                nullable: false,
                                default: null,
                            },
                        ],
                        primaryKey: ["id"],
                    }),
                ],
            };

            const ops = diffSnapshots(current, desired);
            expect(ops).toContainEqual({
                type: "createTable",
                table: desired.tables[0],
            });
        });

        test("detects dropped table", () => {
            const current: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [makeTable({ name: "old_table" })],
            };
            const desired: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [],
            };

            const ops = diffSnapshots(current, desired);
            expect(ops).toContainEqual({
                type: "dropTable",
                schema: "app",
                table: "old_table",
            });
        });
    });

    describe("columns", () => {
        test("detects added column", () => {
            const current: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [
                    makeTable({
                        name: "users",
                        columns: [
                            {
                                name: "id",
                                type: "serial",
                                nullable: false,
                                default: null,
                            },
                        ],
                    }),
                ],
            };
            const desired: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [
                    makeTable({
                        name: "users",
                        columns: [
                            {
                                name: "id",
                                type: "serial",
                                nullable: false,
                                default: null,
                            },
                            {
                                name: "email",
                                type: "text",
                                nullable: false,
                                default: null,
                            },
                        ],
                    }),
                ],
            };

            const ops = diffSnapshots(current, desired);
            expect(ops).toContainEqual({
                type: "addColumn",
                schema: "app",
                table: "users",
                column: {
                    name: "email",
                    type: "text",
                    nullable: false,
                    default: null,
                },
            });
        });

        test("detects dropped column", () => {
            const current: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [
                    makeTable({
                        name: "users",
                        columns: [
                            {
                                name: "id",
                                type: "serial",
                                nullable: false,
                                default: null,
                            },
                            {
                                name: "legacy",
                                type: "text",
                                nullable: true,
                                default: null,
                            },
                        ],
                    }),
                ],
            };
            const desired: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [
                    makeTable({
                        name: "users",
                        columns: [
                            {
                                name: "id",
                                type: "serial",
                                nullable: false,
                                default: null,
                            },
                        ],
                    }),
                ],
            };

            const ops = diffSnapshots(current, desired);
            expect(ops).toContainEqual({
                type: "dropColumn",
                schema: "app",
                table: "users",
                column: "legacy",
            });
        });

        test("detects type change", () => {
            const current: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [
                    makeTable({
                        name: "users",
                        columns: [
                            {
                                name: "age",
                                type: "text",
                                nullable: true,
                                default: null,
                            },
                        ],
                    }),
                ],
            };
            const desired: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [
                    makeTable({
                        name: "users",
                        columns: [
                            {
                                name: "age",
                                type: "integer",
                                nullable: true,
                                default: null,
                            },
                        ],
                    }),
                ],
            };

            const ops = diffSnapshots(current, desired);
            expect(ops).toContainEqual({
                type: "alterColumn",
                schema: "app",
                table: "users",
                column: "age",
                changes: { type: { from: "text", to: "integer" } },
            });
        });

        test("detects nullability change", () => {
            const current: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [
                    makeTable({
                        name: "users",
                        columns: [
                            {
                                name: "email",
                                type: "text",
                                nullable: true,
                                default: null,
                            },
                        ],
                    }),
                ],
            };
            const desired: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [
                    makeTable({
                        name: "users",
                        columns: [
                            {
                                name: "email",
                                type: "text",
                                nullable: false,
                                default: null,
                            },
                        ],
                    }),
                ],
            };

            const ops = diffSnapshots(current, desired);
            expect(ops).toContainEqual({
                type: "alterColumn",
                schema: "app",
                table: "users",
                column: "email",
                changes: { nullable: { from: true, to: false } },
            });
        });

        test("detects default change", () => {
            const current: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [
                    makeTable({
                        name: "users",
                        columns: [
                            {
                                name: "role",
                                type: "text",
                                nullable: false,
                                default: null,
                            },
                        ],
                    }),
                ],
            };
            const desired: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [
                    makeTable({
                        name: "users",
                        columns: [
                            {
                                name: "role",
                                type: "text",
                                nullable: false,
                                default: "'user'",
                            },
                        ],
                    }),
                ],
            };

            const ops = diffSnapshots(current, desired);
            expect(ops).toContainEqual({
                type: "alterColumn",
                schema: "app",
                table: "users",
                column: "role",
                changes: { default: { from: null, to: "'user'" } },
            });
        });

        test("detects multiple changes on the same column", () => {
            const current: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [
                    makeTable({
                        name: "users",
                        columns: [
                            {
                                name: "status",
                                type: "text",
                                nullable: true,
                                default: null,
                            },
                        ],
                    }),
                ],
            };
            const desired: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [
                    makeTable({
                        name: "users",
                        columns: [
                            {
                                name: "status",
                                type: "varchar(50)",
                                nullable: false,
                                default: "'active'",
                            },
                        ],
                    }),
                ],
            };

            const ops = diffSnapshots(current, desired);
            expect(ops).toContainEqual({
                type: "alterColumn",
                schema: "app",
                table: "users",
                column: "status",
                changes: {
                    type: { from: "text", to: "varchar(50)" },
                    nullable: { from: true, to: false },
                    default: { from: null, to: "'active'" },
                },
            });
        });

        test("does not emit alterColumn when column is unchanged", () => {
            const col = {
                name: "id",
                type: "serial",
                nullable: false,
                default: null,
            };
            const snapshot: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [makeTable({ name: "users", columns: [col] })],
            };

            const ops = diffSnapshots(snapshot, snapshot);
            expect(ops).toEqual([]);
        });
    });

    describe("foreign keys", () => {
        test("detects added foreign key", () => {
            const fk = {
                name: "fk_posts_user",
                columns: ["user_id"],
                referencesSchema: "app",
                referencesTable: "users",
                referencesColumns: ["id"],
                onDelete: null,
                onUpdate: null,
            };

            const current: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [makeTable({ name: "posts" })],
            };
            const desired: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [makeTable({ name: "posts", foreignKeys: [fk] })],
            };

            const ops = diffSnapshots(current, desired);
            expect(ops).toContainEqual({
                type: "addForeignKey",
                schema: "app",
                table: "posts",
                foreignKey: fk,
            });
        });

        test("detects dropped foreign key", () => {
            const fk = {
                name: "fk_posts_user",
                columns: ["user_id"],
                referencesSchema: "app",
                referencesTable: "users",
                referencesColumns: ["id"],
                onDelete: null,
                onUpdate: null,
            };

            const current: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [makeTable({ name: "posts", foreignKeys: [fk] })],
            };
            const desired: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [makeTable({ name: "posts" })],
            };

            const ops = diffSnapshots(current, desired);
            expect(ops).toContainEqual({
                type: "dropForeignKey",
                schema: "app",
                table: "posts",
                constraintName: "fk_posts_user",
            });
        });

        test("detects changed foreign key (drop + add)", () => {
            const oldFk = {
                name: "fk_posts_user",
                columns: ["user_id"],
                referencesSchema: "app",
                referencesTable: "users",
                referencesColumns: ["id"],
                onDelete: null,
                onUpdate: null,
            };
            const newFk = {
                ...oldFk,
                onDelete: "CASCADE",
            };

            const current: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [makeTable({ name: "posts", foreignKeys: [oldFk] })],
            };
            const desired: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [makeTable({ name: "posts", foreignKeys: [newFk] })],
            };

            const ops = diffSnapshots(current, desired);
            expect(ops).toContainEqual({
                type: "dropForeignKey",
                schema: "app",
                table: "posts",
                constraintName: "fk_posts_user",
            });
            expect(ops).toContainEqual({
                type: "addForeignKey",
                schema: "app",
                table: "posts",
                foreignKey: newFk,
            });
        });

        test("detects renamed foreign key (same content, different name)", () => {
            const oldFk = {
                name: "fk_posts_user",
                columns: ["user_id"],
                referencesSchema: "app",
                referencesTable: "users",
                referencesColumns: ["id"],
                onDelete: null,
                onUpdate: null,
            };
            const newFk = {
                ...oldFk,
                name: "posts_user_id_fkey",
            };

            const current: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [makeTable({ name: "posts", foreignKeys: [oldFk] })],
            };
            const desired: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [makeTable({ name: "posts", foreignKeys: [newFk] })],
            };

            const ops = diffSnapshots(current, desired);
            expect(ops).toContainEqual({
                type: "renameForeignKey",
                schema: "app",
                table: "posts",
                oldName: "fk_posts_user",
                newName: "posts_user_id_fkey",
            });
            expect(ops).not.toContainEqual(
                expect.objectContaining({ type: "dropForeignKey" }),
            );
            expect(ops).not.toContainEqual(
                expect.objectContaining({ type: "addForeignKey" }),
            );
        });

        test("does not emit rename when foreign key is unchanged", () => {
            const fk = {
                name: "fk_posts_user",
                columns: ["user_id"],
                referencesSchema: "app",
                referencesTable: "users",
                referencesColumns: ["id"],
                onDelete: null,
                onUpdate: null,
            };

            const snapshot: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [makeTable({ name: "posts", foreignKeys: [fk] })],
            };

            const ops = diffSnapshots(snapshot, snapshot);
            expect(ops).toEqual([]);
        });
    });

    describe("unique constraints", () => {
        test("detects added unique constraint", () => {
            const uc = {
                name: "users_email_key",
                columns: ["email"],
            };

            const current: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [makeTable({ name: "users" })],
            };
            const desired: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [makeTable({ name: "users", uniqueConstraints: [uc] })],
            };

            const ops = diffSnapshots(current, desired);
            expect(ops).toContainEqual({
                type: "addUniqueConstraint",
                schema: "app",
                table: "users",
                constraint: uc,
            });
        });

        test("detects dropped unique constraint", () => {
            const uc = {
                name: "users_email_key",
                columns: ["email"],
            };

            const current: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [makeTable({ name: "users", uniqueConstraints: [uc] })],
            };
            const desired: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [makeTable({ name: "users" })],
            };

            const ops = diffSnapshots(current, desired);
            expect(ops).toContainEqual({
                type: "dropUniqueConstraint",
                schema: "app",
                table: "users",
                constraintName: "users_email_key",
            });
        });

        test("detects renamed unique constraint (same content, different name)", () => {
            const oldUc = {
                name: "users_email_key",
                columns: ["email"],
            };
            const newUc = {
                ...oldUc,
                name: "users_email_unique",
            };

            const current: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [
                    makeTable({ name: "users", uniqueConstraints: [oldUc] }),
                ],
            };
            const desired: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [
                    makeTable({ name: "users", uniqueConstraints: [newUc] }),
                ],
            };

            const ops = diffSnapshots(current, desired);
            expect(ops).toContainEqual({
                type: "renameUniqueConstraint",
                schema: "app",
                table: "users",
                oldName: "users_email_key",
                newName: "users_email_unique",
            });
            expect(ops).not.toContainEqual(
                expect.objectContaining({ type: "dropUniqueConstraint" }),
            );
            expect(ops).not.toContainEqual(
                expect.objectContaining({ type: "addUniqueConstraint" }),
            );
        });

        test("detects renamed unique constraint with WHERE clause", () => {
            const oldUc = {
                name: "activity_field_activity_id_field_id_ordinal",
                columns: ["activity_id", "field_id", "ordinal"],
                nullsNotDistinct: false,
                where: "deleted_at IS NULL",
            };
            const newUc = {
                ...oldUc,
                name: "activity_field_activity_id_field_id_ordinal_ukey",
            };

            const current: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [
                    makeTable({
                        name: "activity_field",
                        indexes: [],
                        uniqueConstraints: [oldUc],
                    }),
                ],
            };
            const desired: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [
                    makeTable({
                        name: "activity_field",
                        indexes: [],
                        uniqueConstraints: [newUc],
                    }),
                ],
            };

            const ops = diffSnapshots(current, desired);
            expect(ops).toContainEqual({
                type: "renameUniqueConstraint",
                schema: "app",
                table: "activity_field",
                oldName: "activity_field_activity_id_field_id_ordinal",
                newName: "activity_field_activity_id_field_id_ordinal_ukey",
            });
            expect(ops).not.toContainEqual(
                expect.objectContaining({ type: "dropUniqueConstraint" }),
            );
            expect(ops).not.toContainEqual(
                expect.objectContaining({ type: "addUniqueConstraint" }),
            );
        });

        test("does not emit rename when unique constraint is unchanged", () => {
            const uc = {
                name: "users_email_key",
                columns: ["email"],
            };

            const snapshot: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [makeTable({ name: "users", uniqueConstraints: [uc] })],
            };

            const ops = diffSnapshots(snapshot, snapshot);
            expect(ops).toEqual([]);
        });
    });

    describe("primary keys", () => {
        test("detects changed primary key", () => {
            const current: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [makeTable({ name: "users", primaryKey: ["id"] })],
            };
            const desired: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [
                    makeTable({
                        name: "users",
                        primaryKey: ["id", "tenant_id"],
                    }),
                ],
            };

            const ops = diffSnapshots(current, desired);
            expect(ops).toContainEqual({
                type: "alterPrimaryKey",
                schema: "app",
                table: "users",
                oldConstraintName: "users_pkey",
                oldColumns: ["id"],
                newColumns: ["id", "tenant_id"],
            });
        });

        test("does not emit when primary key is unchanged", () => {
            const snapshot: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [makeTable({ name: "users", primaryKey: ["id"] })],
            };

            const ops = diffSnapshots(snapshot, snapshot);
            expect(ops).toEqual([]);
        });
    });

    describe("operation ordering", () => {
        test("creates schemas before tables", () => {
            const ops = diffSnapshots(emptySnapshot, {
                schemas: ["app"],
                extensions: [],
                tables: [makeTable({ name: "users" })],
            });

            const createSchemaIdx = ops.findIndex(
                (o) => o.type === "createSchema",
            );
            const createTableIdx = ops.findIndex(
                (o) => o.type === "createTable",
            );
            expect(createSchemaIdx).toBeLessThan(createTableIdx);
        });

        test("drops foreign keys before dropping columns", () => {
            const current: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [
                    makeTable({
                        name: "posts",
                        columns: [
                            {
                                name: "user_id",
                                type: "integer",
                                nullable: false,
                                default: null,
                            },
                        ],
                        foreignKeys: [
                            {
                                name: "fk_posts_user",
                                columns: ["user_id"],
                                referencesSchema: "app",
                                referencesTable: "users",
                                referencesColumns: ["id"],
                                onDelete: null,
                                onUpdate: null,
                            },
                        ],
                    }),
                ],
            };
            const desired: SchemaSnapshot = {
                schemas: ["app"],
                extensions: [],
                tables: [makeTable({ name: "posts" })],
            };

            const ops = diffSnapshots(current, desired);
            const dropFkIdx = ops.findIndex((o) => o.type === "dropForeignKey");
            const dropColIdx = ops.findIndex((o) => o.type === "dropColumn");
            expect(dropFkIdx).toBeLessThan(dropColIdx);
        });

        test("drops tables before schemas", () => {
            const current: SchemaSnapshot = {
                schemas: ["old"],
                extensions: [],
                tables: [makeTable({ name: "users", schema: "old" })],
            };
            const desired = emptySnapshot;

            const ops = diffSnapshots(current, desired);
            const dropTableIdx = ops.findIndex((o) => o.type === "dropTable");
            const dropSchemaIdx = ops.findIndex((o) => o.type === "dropSchema");
            expect(dropTableIdx).toBeLessThan(dropSchemaIdx);
        });
    });

    describe("indexes", () => {
        test("creates the indexes of a new table after the table", () => {
            const desired = withIndexes([
                makeIndex({ name: "posts_title_idx" }),
            ]);
            const ops = diffSnapshots(
                { ...emptySnapshot, schemas: ["app"] },
                desired,
            );
            expect(ops).toEqual([
                { type: "createTable", table: desired.tables[0] },
                {
                    type: "createIndex",
                    schema: "app",
                    table: "posts",
                    index: desired.tables[0]!.indexes[0],
                },
            ]);
        });

        test("returns no operations for unchanged indexes", () => {
            const indexes = [
                makeIndex({
                    name: "posts_author_id_title_idx",
                    columns: [
                        indexColumn("author_id"),
                        indexColumn("title", { order: "desc", nulls: "first" }),
                    ],
                }),
                makeIndex({
                    name: "posts_title_trgm",
                    method: "gin",
                    columns: [
                        indexColumn("title", { opclass: "gin_trgm_ops" }),
                    ],
                }),
            ];
            expect(
                diffSnapshots(withIndexes(indexes), withIndexes(indexes)),
            ).toEqual([]);
        });

        test("doesn't compare the text of expressions and predicates, which Postgres rewrites", () => {
            const current = withIndexes([
                makeIndex({
                    name: "posts_lower_title",
                    columns: [],
                    expression: "lower(title)",
                    where: "(author_id IS NOT NULL)",
                }),
            ]);
            const desired = withIndexes([
                makeIndex({
                    name: "posts_lower_title",
                    columns: [],
                    expression: 'lower("title")',
                    where: '"author_id" is not null',
                }),
            ]);
            expect(diffSnapshots(current, desired)).toEqual([]);
        });

        test("ignores the schema of an operator class", () => {
            const current = withIndexes([
                makeIndex({
                    name: "posts_title_trgm",
                    method: "gin",
                    columns: [
                        indexColumn("title", { opclass: "gin_trgm_ops" }),
                    ],
                }),
            ]);
            const desired = withIndexes([
                makeIndex({
                    name: "posts_title_trgm",
                    method: "gin",
                    columns: [
                        indexColumn("title", {
                            opclass: "public.gin_trgm_ops",
                        }),
                    ],
                }),
            ]);
            expect(diffSnapshots(current, desired)).toEqual([]);
        });

        test("creates a new index", () => {
            const index = makeIndex({ name: "posts_title_idx" });
            expect(
                diffSnapshots(withIndexes([]), withIndexes([index])),
            ).toEqual([
                { type: "createIndex", schema: "app", table: "posts", index },
            ]);
        });

        test("drops an index that's no longer defined", () => {
            expect(
                diffSnapshots(
                    withIndexes([makeIndex({ name: "posts_title_idx" })]),
                    withIndexes([]),
                ),
            ).toEqual([
                {
                    type: "dropIndex",
                    schema: "app",
                    table: "posts",
                    indexName: "posts_title_idx",
                },
            ]);
        });

        test.each([
            ["method", { method: "hash" }],
            ["columns", { columns: [indexColumn("author_id")] }],
            [
                "column order",
                { columns: [indexColumn("title", { order: "desc" })] },
            ],
            [
                "null ordering",
                { columns: [indexColumn("title", { nulls: "first" })] },
            ],
            [
                "operator class",
                {
                    columns: [
                        indexColumn("title", { opclass: "text_pattern_ops" }),
                    ],
                },
            ],
            ["predicate (added)", { where: "author_id IS NOT NULL" }],
        ] as [string, Partial<IndexSnapshot>][])(
            "drops and recreates an index whose %s changed",
            (_, change) => {
                const index = makeIndex({ name: "posts_title_idx", ...change });
                expect(
                    diffSnapshots(
                        withIndexes([makeIndex({ name: "posts_title_idx" })]),
                        withIndexes([index]),
                    ),
                ).toEqual([
                    {
                        type: "dropIndex",
                        schema: "app",
                        table: "posts",
                        indexName: "posts_title_idx",
                    },
                    {
                        type: "createIndex",
                        schema: "app",
                        table: "posts",
                        index,
                    },
                ]);
            },
        );

        test("drops and recreates an expression index replaced by a column index", () => {
            const index = makeIndex({ name: "posts_title_idx" });
            expect(
                diffSnapshots(
                    withIndexes([
                        makeIndex({
                            name: "posts_title_idx",
                            columns: [],
                            expression: "lower(title)",
                        }),
                    ]),
                    withIndexes([index]),
                ).map((o) => o.type),
            ).toEqual(["dropIndex", "createIndex"]);
        });

        test("renames an index whose name changed but definition didn't", () => {
            expect(
                diffSnapshots(
                    withIndexes([makeIndex({ name: "old_name" })]),
                    withIndexes([makeIndex({ name: "new_name" })]),
                ),
            ).toEqual([
                {
                    type: "renameIndex",
                    schema: "app",
                    table: "posts",
                    oldName: "old_name",
                    newName: "new_name",
                },
            ]);
        });

        test("replaces, rather than renames, an expression index with a new name", () => {
            const index = makeIndex({
                name: "new_name",
                columns: [],
                expression: "lower(title)",
            });
            expect(
                diffSnapshots(
                    withIndexes([
                        makeIndex({
                            name: "old_name",
                            columns: [],
                            expression: "lower(title)",
                        }),
                    ]),
                    withIndexes([index]),
                ),
            ).toEqual([
                {
                    type: "dropIndex",
                    schema: "app",
                    table: "posts",
                    indexName: "old_name",
                },
                { type: "createIndex", schema: "app", table: "posts", index },
            ]);
        });

        test("drops an index before dropping its column, and creates one after adding its column", () => {
            const ops = diffSnapshots(
                withIndexes(
                    [
                        makeIndex({
                            name: "posts_author_id_idx",
                            columns: [indexColumn("author_id")],
                        }),
                    ],
                    ["id", "title", "author_id"],
                ),
                withIndexes(
                    [
                        makeIndex({
                            name: "posts_editor_id_idx",
                            columns: [indexColumn("editor_id")],
                        }),
                    ],
                    ["id", "title", "editor_id"],
                ),
            );
            expect(ops.map((o) => o.type)).toEqual([
                "dropIndex",
                "addColumn",
                "dropColumn",
                "createIndex",
            ]);
        });

        test("drops an index before altering a column's type, which would rebuild it", () => {
            const current = withIndexes([
                makeIndex({
                    name: "posts_title_idx",
                    columns: [
                        indexColumn("title", { opclass: "text_pattern_ops" }),
                    ],
                }),
            ]);
            const desired: SchemaSnapshot = {
                ...withIndexes([]),
                tables: [
                    makeTable({
                        name: "posts",
                        columns: [
                            textColumn("id"),
                            { ...textColumn("title"), type: "varchar(100)" },
                            textColumn("author_id"),
                        ],
                        primaryKey: ["id"],
                    }),
                ],
            };
            expect(diffSnapshots(current, desired).map((o) => o.type)).toEqual([
                "dropIndex",
                "alterColumn",
            ]);
        });

        test("matches an expression index that Postgres reports as a column with an operator class", () => {
            const current = withIndexes([
                makeIndex({
                    name: "posts_title_trgm",
                    method: "gin",
                    columns: [
                        indexColumn("title", { opclass: "gin_trgm_ops" }),
                    ],
                }),
            ]);
            const desired = withIndexes([
                makeIndex({
                    name: "posts_title_trgm",
                    method: "gin",
                    columns: [],
                    expression: "title gin_trgm_ops",
                }),
            ]);
            expect(diffSnapshots(current, desired)).toEqual([]);
        });

        test("matches an explicitly named default operator class", () => {
            const current = withIndexes([
                makeIndex({
                    name: "posts_title_idx",
                    columns: [
                        indexColumn("title", { defaultOpclass: "text_ops" }),
                    ],
                }),
            ]);
            const desired = withIndexes([
                makeIndex({
                    name: "posts_title_idx",
                    columns: [indexColumn("title", { opclass: "text_ops" })],
                }),
            ]);
            expect(diffSnapshots(current, desired)).toEqual([]);
            expect(
                diffSnapshots(
                    current,
                    withIndexes([
                        makeIndex({
                            name: "posts_title_idx",
                            columns: [
                                indexColumn("title", {
                                    opclass: "text_pattern_ops",
                                }),
                            ],
                        }),
                    ]),
                ),
            ).toHaveLength(2);
        });

        test("rebuilds an index to go back to the default operator class", () => {
            const withOpclass = (opclass: string | null) =>
                withIndexes([
                    makeIndex({
                        name: "posts_title_idx",
                        columns: [indexColumn("title", { opclass })],
                    }),
                ]);
            expect(
                diffSnapshots(withOpclass("text_ops"), withOpclass(null)).map(
                    (o) => o.type,
                ),
            ).toEqual(["dropIndex", "createIndex"]);
        });

        test("rebuilds an index when a column it includes is dropped", () => {
            const index = makeIndex({ name: "posts_title_idx" });
            const current = withIndexes([{ ...index, include: ["author_id"] }]);

            expect(diffSnapshots(current, withIndexes([index]))).toEqual([]);
            expect(
                diffSnapshots(
                    current,
                    withIndexes([index], ["id", "title"]),
                ).map((o) => o.type),
            ).toEqual(["dropIndex", "dropColumn", "createIndex"]);
        });

        test("drops an index before the extension its operator class is from", () => {
            const index = makeIndex({
                name: "posts_title_idx",
                method: "gin",
                columns: [indexColumn("title", { opclass: "gin_trgm_ops" })],
            });
            const current = {
                ...withIndexes([index]),
                extensions: [{ name: "pg_trgm", schema: "app" }],
            };

            expect(
                diffSnapshots(current, withIndexes([])).map((o) => o.type),
            ).toEqual(["dropIndex", "dropExtension"]);
        });

        test("compares operator class schemas if both have one", () => {
            const diff = (from: string, to: string) => {
                const [current, desired] = [from, to].map((opclass) =>
                    withIndexes([
                        makeIndex({
                            name: "posts_title_idx",
                            columns: [indexColumn("title", { opclass })],
                        }),
                    ]),
                );
                return diffSnapshots(current!, desired!).map((o) => o.type);
            };
            expect(diff("a.my_ops", "a.my_ops")).toEqual([]);
            expect(diff("a.my_ops", "my_ops")).toEqual([]);
            expect(diff("my_ops", "a.my_ops")).toEqual([]);
            expect(diff("a.my_ops", "b.my_ops")).toEqual([
                "dropIndex",
                "createIndex",
            ]);
        });

        test("rebuilds an invalid index", () => {
            const index = makeIndex({ name: "posts_title_idx" });
            expect(
                diffSnapshots(
                    withIndexes([{ ...index, invalid: true }]),
                    withIndexes([index]),
                ).map((o) => o.type),
            ).toEqual(["dropIndex", "createIndex"]);
        });
    });
});
