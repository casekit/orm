import { SQLStatement } from "@casekit/sql";

export interface NormalizedIndexColumn {
    column: string;
    order: "asc" | "desc";
    nulls: "first" | "last";
    opclass: string | null;
}

export interface NormalizedIndexDefinition {
    name: string;
    /** The index method, e.g. "btree" or "gin". */
    method: string;
    /** The key columns. Empty for an expression index. */
    columns: NormalizedIndexColumn[];
    expression: SQLStatement | null;
    where: SQLStatement | null;
}
