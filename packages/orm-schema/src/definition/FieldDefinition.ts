import { z } from "zod";

import { SQLStatement } from "@casekit/sql";

import { PostgresDataTypes } from "./PostgresDataTypes.js";

/**
 * A type name casekit knows how to parse without help, optionally
 * followed by modifiers or array brackets: `text`, `varchar(50)`,
 * `timestamptz(3)`, `integer[]`.
 */
export type BuiltInFieldType =
    | `${PostgresDataTypes[keyof PostgresDataTypes]}${string}` // the string at the end allows for modifiers and arrays
    | `${Uppercase<PostgresDataTypes[keyof PostgresDataTypes]>}${string}`;

/**
 * Every field has a postgres type. A type casekit knows how to parse
 * (see `BuiltInFieldType`) can leave the Zod schema to be inferred; any
 * other type, such as an extension's (`vector(384)`), a domain or an
 * enum, works too, but needs a `zodSchema`, because casekit can't guess
 * what its values look like.
 */
export type FieldDefinition = FieldDefinitionOptions &
    (
        | {
              /**
               * The postgresql datatype of the column.
               */
              type: BuiltInFieldType;

              /**
               * A Zod schema used to infer the type of the column and to
               * validate/transform data coming from the database.
               * If not specified, an attempt will be made to infer a basic schema
               * based on the postgresql data type of the column. Specifying it
               * allows to you configure more sophisticated parsing, validation,
               * and transformations.
               */
              zodSchema?: z.ZodType;
          }
        | {
              /**
               * The postgresql datatype of the column. Any type the database
               * knows, as you would write it in `CREATE TABLE`, e.g.
               * `vector(384)` or `my_schema.mood`.
               */
              type: string;

              /**
               * A Zod schema used to infer the type of the column and to
               * validate/transform data coming from the database. Required
               * for types casekit doesn't know how to parse.
               */
              zodSchema: z.ZodType;
          }
    );

interface FieldDefinitionOptions {
    /**
     * The name of the column in the database. If not specified,
     * it will be inferred based on the model's field name,
     * with any column naming function (e.g. `snakeCase`) specified
     * in the config applied.
     */
    column?: string;

    /**
     * Are null values allowed in this column?
     */
    nullable?: boolean;

    /**
     * The default value for this column, if it has one. This can be either a value such
     * as a number or string, or if you want to specify a SQL function for the default,
     * you can use the `sql` tagged template literal. Examples include:
     *
     * default: 3,
     *
     * or
     *
     * default: "foo",
     *
     * or
     *
     * default: sql`uuid_generate_v4()`,
     */
    default?: unknown;

    /**
     * Is this column unique? If so, you can specify a where clause to
     * specify a partial unique index, and whether nulls should be considered
     * distinct.
     */
    unique?:
        boolean | { where?: SQLStatement | null; nullsNotDistinct?: boolean };

    /**
     * Is this column a single-column primary key?
     */
    primaryKey?: boolean;

    /**
     * Is this column a foreign key? If so, you can specify the table and column it references,
     * and what should happen on update or delete.
     */
    references?: {
        schema?: string;
        model: string;
        field: string;
        onUpdate?: "RESTRICT" | "CASCADE" | "SET NULL" | "SET DEFAULT" | null;
        onDelete?: "RESTRICT" | "CASCADE" | "SET NULL" | "SET DEFAULT" | null;
    } | null;

    /**
     * Is this column provided by middleware? If so, it will not be included in
     * the set of required columns for inserts and updates.
     */

    provided?: boolean;
}
