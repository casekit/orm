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
     * Connection settings, or an existing `pg.Pool` to share with the rest
     * of the app. The ORM never ends a pool it was given: closing the ORM
     * leaves it open for its owner.
     */
    readonly connection?:
        pg.ConnectionConfig | pg.PoolConfig | pg.PoolOptions | pg.Pool | null;
    readonly pool?: boolean;
    readonly logger?: Logger;
    /**
     * Include each query's bound values in the debug log. Off by default,
     * because values are usually user data (emails, free text, tokens).
     */
    readonly logQueryValues?: boolean;
    readonly naming?: {
        readonly column?: (name: string) => string;
        readonly table?: (name: string) => string;
    };
}
