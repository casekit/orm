import { orderBy } from "es-toolkit";

import { Orm } from "@casekit/orm";

import {
    type CheckConstraint,
    getCheckConstraints,
} from "./pull/getCheckConstraints.js";
import { type Column, getColumns } from "./pull/getColumns.js";
import { type ForeignKey, getForeignKeys } from "./pull/getForeignKeys.js";
import { type PrimaryKey, getPrimaryKeys } from "./pull/getPrimaryKeys.js";
import { getTablesWithoutColumns } from "./pull/getTablesWithoutColumns.js";
import {
    type UniqueConstraint,
    getUniqueConstraints,
} from "./pull/getUniqueConstraints.js";
import { pullDefault } from "./pull/pullDefault.js";

export type Table = {
    schema: string;
    name: string;
    columns: Column[];
    foreignKeys: ForeignKey[];
    primaryKey: PrimaryKey | null;
    uniqueConstraints: UniqueConstraint[];
    checks?: CheckConstraint[];
};

export const pull = async (db: Orm, schemas: string[]): Promise<Table[]> => {
    const [
        tablesWithoutColumns,
        columns,
        foreignKeys,
        primaryKeys,
        uniqueConstraints,
        checks,
    ] = await Promise.all([
        db.query(getTablesWithoutColumns(schemas)),
        db.query(getColumns(schemas)),
        db.query(getForeignKeys(schemas)),
        db.query(getPrimaryKeys(schemas)),
        db.query(getUniqueConstraints(schemas)),
        db.query(getCheckConstraints(schemas)),
    ]);

    const tablesMap = new Map<string, Table>();

    const getOrAddTable = (schema: string, name: string): Table => {
        const key = `${schema}.${name}`;
        const existing = tablesMap.get(key);
        if (existing) return existing;
        const table: Table = {
            schema,
            name,
            columns: [],
            foreignKeys: [],
            primaryKey: null,
            uniqueConstraints: [],
            checks: [],
        };
        tablesMap.set(key, table);
        return table;
    };

    for (const column of orderBy(columns, ["ordinalPosition"], ["asc"])) {
        // Normalize the default value using pullDefault
        const normalizedColumn = {
            ...column,
            default: pullDefault(column.default),
        };

        getOrAddTable(column.schema, column.table).columns.push(
            normalizedColumn,
        );
    }

    for (const { schema, name } of tablesWithoutColumns) {
        getOrAddTable(schema, name);
    }

    for (const fk of foreignKeys) {
        const key = `${fk.schema}.${fk.tableFrom}`;
        const table = tablesMap.get(key);
        if (table) {
            table.foreignKeys.push(fk);
        }
    }

    for (const pk of primaryKeys) {
        const key = `${pk.schema}.${pk.table}`;
        const table = tablesMap.get(key);
        if (table) {
            table.primaryKey = pk;
        }
    }

    for (const uc of uniqueConstraints) {
        const key = `${uc.schema}.${uc.table}`;
        const table = tablesMap.get(key);
        if (table) {
            table.uniqueConstraints.push(uc);
        }
    }

    for (const check of checks) {
        tablesMap.get(`${check.schema}.${check.table}`)?.checks?.push(check);
    }

    return orderBy(
        Array.from(tablesMap.values()),
        ["schema", "name"],
        ["asc", "asc"],
    );
};
