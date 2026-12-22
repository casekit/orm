import pg from "pg";

import { Logger } from "./Logger.js";
import { ExtensionDefinition } from "./definition/ExtensionDefinition.js";
import { ModelDefinitions } from "./definition/ModelDefinitions.js";
import { OperatorDefinitions } from "./definition/OperatorDefinitions.js";

export interface Config {
    readonly schema?: string;
    readonly models: ModelDefinitions;
    readonly operators?: OperatorDefinitions;
    readonly extensions?: readonly ExtensionDefinition[];
    /**
     * Connection settings, or an existing `pg.Pool` to share with the rest
     * of the app. The ORM never ends a pool it was given: closing the ORM
     * leaves it open for its owner.
     */
    readonly connection?:
        pg.ConnectionConfig | pg.PoolConfig | pg.PoolOptions | pg.Pool | null;
    readonly pool?: boolean;
    readonly logger?: Logger;
    readonly naming?: {
        readonly column?: (name: string) => string;
        readonly table?: (name: string) => string;
    };
}
