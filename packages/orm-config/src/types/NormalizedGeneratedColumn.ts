import { SQLStatement } from "@casekit/sql";

export interface NormalizedGeneratedColumn {
    expression: SQLStatement;
    stored: boolean;
}
