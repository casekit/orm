import { uniq } from "es-toolkit";

import {
    NormalizedConfig,
    NormalizedModelDefinition,
    getField,
} from "@casekit/orm-config";
import {
    ModelDefinition,
    ModelDefinitions,
    ModelName,
} from "@casekit/orm-schema";
import { SQLStatement, sql } from "@casekit/sql";

import { CreateManyParams } from "#types/CreateManyParams.js";
import { makeTableAlias } from "#util/makeTableAlias.js";
import { Middleware } from "../types/Middleware.js";
import { ConflictRefs, OnConflictClause } from "../types/OnConflictClause.js";
import { UpdateValues } from "../types/UpdateValues.js";
import { applySetMiddleware } from "../util/applySetMiddleware.js";
import { applyValuesMiddleware } from "../util/applyValuesMiddleware.js";
import { assertWritable } from "../util/assertWritable.js";
import { buildWhere } from "./buildWhere.js";
import { ConflictAction, CreateBuilder, Table } from "./types.js";

export const buildCreate = (
    config: NormalizedConfig,
    middleware: Middleware[],
    modelName: string,
    query: CreateManyParams<ModelDefinitions, ModelName<ModelDefinitions>>,
    path: string[] = [],
    tableIndex = 0,
): CreateBuilder => {
    const model = config.models[modelName];
    if (!model) throw new Error(`Model "${modelName}" not found`);

    // Apply values middleware to each value object
    const processedValues = query.values.map((v) =>
        applyValuesMiddleware(config, middleware, modelName, v),
    );

    const fields = uniq(processedValues.flatMap(Object.keys));
    assertWritable(model, fields);

    const table: Table = {
        schema: model.schema,
        name: model.table,
        alias: makeTableAlias(tableIndex),
        model: modelName,
    };

    const columns = fields.map((f) => model.fields[f]!.column);
    const values = processedValues.map((v) => fields.map((f) => v[f] ?? null));
    const returning =
        query.returning?.map((f, index) => ({
            name: model.fields[f]!.column,
            alias: `${table.alias}_${index}`,
            path: [...path, f],
        })) ?? [];

    return {
        table,
        columns,
        values,
        returning,
        onConflict: buildConflictAction(
            config,
            middleware,
            model,
            table,
            query.onConflict,
        ),
    };
};

const buildConflictAction = (
    config: NormalizedConfig,
    middleware: Middleware[],
    model: NormalizedModelDefinition,
    table: Table,
    onConflict: OnConflictClause<ModelDefinition> | undefined,
): ConflictAction | undefined => {
    if (!onConflict) return undefined;

    const columnOf = (field: string) => getField(model, field).column;

    if (onConflict.do === "nothing") {
        return {
            do: "nothing",
            // An empty target means the same as none: ON CONFLICT () is a
            // syntax error.
            target: onConflict.target?.length
                ? onConflict.target.map(columnOf)
                : null,
        };
    }

    if (onConflict.target.length === 0) {
        throw new Error(
            `onConflict: { do: "update" } needs a target on model "${model.name}"`,
        );
    }

    const fields = Object.keys(model.fields);
    const refs: ConflictRefs<ModelDefinition> = {
        existing: Object.fromEntries(
            fields.map((f) => [
                f,
                sql`${sql.ident(table.alias)}.${sql.ident(columnOf(f))}`,
            ]),
        ),
        excluded: Object.fromEntries(
            fields.map((f) => [f, sql`excluded.${sql.ident(columnOf(f))}`]),
        ),
    };

    const set = (
        typeof onConflict.set === "function"
            ? onConflict.set(refs)
            : Array.isArray(onConflict.set)
              ? // A list of fields means "take the value we tried to insert".
                Object.fromEntries(
                    (onConflict.set as readonly string[]).map((f) => [
                        f,
                        refs.excluded[f],
                    ]),
                )
              : onConflict.set
    ) as UpdateValues<ModelDefinition>;

    // The update half of an upsert is an update, so it gets the same set
    // middleware (e.g. bumping an updatedAt field) as updateOne/updateMany.
    const processedSet = applySetMiddleware(
        config,
        middleware,
        model.name,
        set,
    );

    assertWritable(model, Object.keys(processedSet));
    const entries = Object.entries(processedSet).map(
        ([field, value]): [string, unknown] => [columnOf(field), value],
    );

    if (entries.length === 0) {
        throw new Error(
            `onConflict: { do: "update" } needs at least one field to set on model "${model.name}"`,
        );
    }

    // Likewise its WHERE gets the where middleware, so that (say) a
    // soft-delete or tenant-scoping middleware stops an upsert from
    // updating a row that updateOne couldn't see either.
    const conditions = [
        onConflict.where?.(refs) ?? null,
        buildWhere(config, middleware, table, {}),
    ].filter((c): c is SQLStatement => c !== null);

    return {
        do: "update",
        target: onConflict.target.map(columnOf),
        set: entries,
        where:
            conditions.length === 0
                ? null
                : sql.join(
                      conditions.map((c) => sql`(${c})`),
                      " AND ",
                  ),
    };
};
