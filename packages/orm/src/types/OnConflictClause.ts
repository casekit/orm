import { DeepReadonly } from "ts-essentials";

import {
    FieldName,
    FieldType,
    ModelDefinition,
    WritableField,
} from "@casekit/orm-schema";
import { SQLStatement } from "@casekit/sql";

/**
 * Column references for use in upsert expressions, keyed by field name:
 * `existing` is the row already in the table, `excluded` is the row that
 * failed to insert.
 */
export type ConflictRefs<Model extends ModelDefinition> = {
    readonly existing: Readonly<Record<FieldName<Model>, SQLStatement>>;
    readonly excluded: Readonly<Record<FieldName<Model>, SQLStatement>>;
};

/**
 * Values for the update half of an upsert: each field is set either to a
 * value or to a SQL expression.
 */
export type UpsertSetValues<Model extends ModelDefinition> = {
    readonly [K in WritableField<Model>]?:
        DeepReadonly<FieldType<Model, K>> | SQLStatement;
};

/**
 * What to do when an insert hits a unique or primary key constraint.
 *
 * - `{ do: "nothing" }` skips conflicting rows. `target` optionally names
 *   the conflicting fields; without it any constraint counts.
 * - `{ do: "update", target, set }` updates the existing row instead.
 *   `target` must match a primary key or unique constraint. `set` is one of:
 *   - a list of fields to copy from the row being inserted;
 *   - an object of values or SQL expressions;
 *   - a function of `{ existing, excluded }` returning such an object.
 *
 *   `where`, a function of `{ existing, excluded }` returning a SQL
 *   condition, skips the update when false; the row is then not returned.
 *   Set and where middleware apply to the update, as they do for
 *   updateOne.
 */
export type OnConflictClause<Model extends ModelDefinition> =
    | {
          do: "nothing";
          target?: readonly FieldName<Model>[];
      }
    | {
          do: "update";
          target: readonly FieldName<Model>[];
          set:
              | readonly WritableField<Model>[]
              | UpsertSetValues<Model>
              | ((refs: ConflictRefs<Model>) => UpsertSetValues<Model>);
          where?: (refs: ConflictRefs<Model>) => SQLStatement;
      };
