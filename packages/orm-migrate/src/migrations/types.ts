/**
 * A normalised, diffable representation of a database schema.
 * Both the TypeScript config and the pulled DB state
 * get converted into this shape before diffing.
 */
export interface SchemaSnapshot {
    schemas: string[];
    extensions: ExtensionSnapshot[];
    tables: TableSnapshot[];
}

export interface ExtensionSnapshot {
    name: string;
    schema: string;
}

export interface TableSnapshot {
    schema: string;
    name: string;
    columns: ColumnSnapshot[];
    primaryKey: PrimaryKeySnapshot;
    foreignKeys: ForeignKeySnapshot[];
    uniqueConstraints: UniqueConstraintSnapshot[];
    indexes: IndexSnapshot[];
}

export interface PrimaryKeySnapshot {
    name: string | null; // constraint name, null if no PK
    columns: string[];
}

export interface ColumnSnapshot {
    name: string;
    type: string;
    nullable: boolean;
    default: string | null;
}

export interface ForeignKeySnapshot {
    name: string;
    columns: string[];
    referencesSchema: string;
    referencesTable: string;
    referencesColumns: string[];
    onDelete: string | null;
    onUpdate: string | null;
}

export interface UniqueConstraintSnapshot {
    name: string;
    columns: string[];
    nullsNotDistinct?: boolean;
    where?: string | null;
}

export interface IndexColumnSnapshot {
    column: string;
    order: "asc" | "desc";
    nulls: "first" | "last";
    /** The operator class, or null for the column type's default. */
    opclass: string | null;
    /**
     * When pulled from the database with the default operator class, that
     * class's name, so a config naming it explicitly still matches.
     */
    defaultOpclass?: string | null;
}

export interface IndexSnapshot {
    name: string;
    /** The index method, e.g. "btree" or "gin". */
    method: string;
    /** The key columns. Empty for an expression index. */
    columns: IndexColumnSnapshot[];
    /**
     * The key list of an expression index, or null. Postgres rewrites
     * expressions, so it's only compared for presence, not content.
     */
    expression: string | null;
    /**
     * The partial index predicate, or null. Like expression, Postgres
     * rewrites it, so it's only compared for presence, not content.
     */
    where: string | null;
    /**
     * The INCLUDE columns of a pulled index. Models can't declare these, so
     * they aren't compared, but dropping one drops the whole index.
     */
    include?: string[];
    /**
     * Set on a pulled index that a failed CREATE INDEX CONCURRENTLY left
     * unusable, so generate rebuilds it.
     */
    invalid?: boolean;
}
