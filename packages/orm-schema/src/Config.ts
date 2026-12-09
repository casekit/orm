import pg from "pg";

import { Logger } from "./Logger.js";
import { ModelDefinitions } from "./definition/ModelDefinitions.js";
import { OperatorDefinitions } from "./definition/OperatorDefinitions.js";

export interface Config {
    readonly schema?: string;
    readonly models: ModelDefinitions;
    readonly operators?: OperatorDefinitions;
    readonly extensions?: readonly string[];
    /**
     * Tables in the database that casekit should leave alone: migrations
     * never create, alter or drop them, and `db drop` keeps them. Use this
     * for tables owned by another tool (an auth library, a job queue)
     * that live in the same schema as your models.
     *
     * Each entry is a table name as it appears in the database, either
     * `"table"` (in the config's default `schema`) or `"schema.table"`.
     * Naming functions are not applied.
     *
     * Foreign keys from your models' tables to an unmanaged table are left
     * alone too, so you can add them by hand in a migration.
     */
    readonly unmanaged?: readonly string[];
    readonly connection?:
        pg.ConnectionConfig | pg.PoolConfig | pg.PoolOptions | null;
    readonly pool?: boolean;
    readonly logger?: Logger;
    readonly naming?: {
        readonly column?: (name: string) => string;
        readonly table?: (name: string) => string;
    };
}
