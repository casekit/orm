import { SQLStatement } from "@casekit/sql";

/**
 * A field in an index, with optional sort order, null ordering and
 * operator class. A bare string is the field name with the defaults.
 */
export type IndexFieldDefinition =
    | string
    | {
          field: string;
          /** Sort order. Only btree indexes support this. Defaults to `"asc"`. */
          order?: "asc" | "desc";
          /**
           * Where nulls sort. Only btree indexes support this. Defaults to
           * `"last"` for ascending order and `"first"` for descending.
           */
          nulls?: "first" | "last";
          /**
           * The operator class to index this field with, e.g.
           * `"gin_trgm_ops"` or `"vector_cosine_ops"`. Defaults to the
           * column type's default operator class for the index method.
           */
          opclass?: string;
      };

interface BaseIndexDefinition {
    /**
     * The index method, e.g. `"btree"`, `"gin"`, `"gist"`, `"brin"`,
     * `"hash"` or `"hnsw"`. Defaults to `"btree"`.
     */
    using?: string;

    /**
     * Makes this a partial index: only rows matching the condition are
     * indexed.
     *
     * Postgres rewrites the condition when it stores it, so migrations
     * can't reliably compare it with this one. Changing the condition of
     * an existing index isn't detected: rename the index as well, and the
     * old one is dropped and the new one created.
     */
    where?: SQLStatement | null;
}

/**
 * A (non-unique) index on one or more fields.
 */
export interface FieldsIndexDefinition extends BaseIndexDefinition {
    /**
     * The index name. Defaults to `<table>_<column>_..._idx`.
     */
    name?: string;
    fields: IndexFieldDefinition[];
    expression?: never;
}

/**
 * A (non-unique) index on one or more expressions, e.g.
 * `` sql`lower(email)` `` or `` sql`search_title gin_trgm_ops` ``.
 */
export interface ExpressionIndexDefinition extends BaseIndexDefinition {
    /**
     * The index name. Required for expression indexes: Postgres rewrites
     * expressions when it stores them, so migrations identify an expression
     * index by its name. To change the expression, change the name too.
     */
    name: string;
    /**
     * The index's key list, written as it would appear between the
     * parentheses of `CREATE INDEX ... (...)`, including any operator
     * classes or sort orders. Columns are referred to by column name, not
     * field name.
     */
    expression: SQLStatement;
    fields?: never;
}

export type IndexDefinition = FieldsIndexDefinition | ExpressionIndexDefinition;
