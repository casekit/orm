import pg from "pg";

import { Logger, OperatorDefinitions } from "@casekit/orm-schema";

import { NormalizedExtensionDefinition } from "./NormalizedExtensionDefinition.js";
import { NormalizedModelDefinition } from "./NormalizedModelDefinition.js";

export interface NormalizedConfig {
    readonly schema: string;
    readonly models: Record<string, NormalizedModelDefinition>;
    readonly operators: OperatorDefinitions;
    readonly extensions: readonly NormalizedExtensionDefinition[];
    readonly connection:
        pg.ConnectionConfig | pg.PoolConfig | pg.PoolOptions | pg.Pool | null;
    readonly pool: boolean;
    readonly logger: Logger;
    readonly naming: {
        readonly column: (name: string) => string;
        readonly table: (name: string) => string;
    };
}
