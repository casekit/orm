import { ConnectionConfig } from "pg";
import { ArgumentsCamelCase, InferredOptionTypes, Options } from "yargs";

import { Orm } from "@casekit/orm";

import { globalOptions } from "#options.js";

export interface OrmCLIConfig {
    db: Orm;
    directory: string;
    migrate?: {
        connection?: ConnectionConfig;
        migrationsPath?: string;
    };
}

export type Builder = Record<string, Options>;

/**
 * A command's arguments: its own options and the global ones. An option a
 * command declares itself (`force`, say) replaces the global one of the same
 * name, as yargs types it (`Omit<T, keyof O> & InferredOptionTypes<O>`):
 * intersecting the two definitions instead made it `never` wherever their
 * literal types differ (an `as const` builder's `desc`).
 */
type CommandArgs<T extends Builder> = Omit<
    InferredOptionTypes<typeof globalOptions>,
    keyof T
> &
    InferredOptionTypes<T>;

export type CommandOptions<T extends Builder = Record<string, never>> =
    ArgumentsCamelCase<CommandArgs<T>>;

// ArgumentsCamelCase is written out, not CommandOptions, so that yargs'
// command() can infer its arguments' type from the handler's.
export type Handler<T extends Builder = Record<string, never>> = (
    opts: ArgumentsCamelCase<CommandArgs<T>>,
) => void | Promise<void>;
