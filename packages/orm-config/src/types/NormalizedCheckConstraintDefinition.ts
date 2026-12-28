import { SQLStatement } from "@casekit/sql";

export interface NormalizedCheckConstraintDefinition {
    name: string;
    expression: SQLStatement;
}
