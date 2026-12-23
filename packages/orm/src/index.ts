/* v8 ignore start */
export * from "./operators.js";

export { orm, type Orm } from "./orm.js";

export {
    CreateFailedError,
    NotFoundError,
    OrmError,
    type SingleRowOperation,
    TooManyRowsError,
} from "./errors.js";

export type {
    Config,
    FieldDefinition,
    ForeignKeyDefinition,
    IndexDefinition,
    IndexFieldDefinition,
    ModelDefinition,
    ModelDefinitions,
    ModelType,
    OperatorDefinition,
    OperatorDefinitions,
    PostgresDataTypes,
    RelationDefinition,
    UniqueConstraintDefinition,
} from "@casekit/orm-schema";

export type { FindParams } from "./types/FindParams.js";
export type { FindResult } from "./types/FindResult.js";
export type { IncludeClause } from "./types/IncludeClause.js";
export type { Middleware } from "./types/Middleware.js";
export type {
    ConflictRefs,
    OnConflictClause,
    UpsertSetValues,
} from "./types/OnConflictClause.js";
export type { OrderByClause } from "./types/OrderByClause.js";
export type { SelectClause } from "./types/SelectClause.js";
export type { DefaultOperators, WhereClause } from "./types/WhereClause.js";

export { SQLStatement, sql } from "@casekit/sql";
/* v8 ignore stop */
