import { Logger } from "@casekit/orm-schema";

/**
 * This needs a lot of work, but leaving as it is for now.
 */
const log = (f: (...args: unknown[]) => void, args: unknown[]) => {
    for (const arg of args) {
        if (arg === null || arg === undefined) continue;

        if (arg instanceof Error) {
            f(arg);
        } else if (typeof arg === "object") {
            for (const k of Object.getOwnPropertyNames(arg)) {
                f(`${k}: ${(arg as Record<string, unknown>)[k]}`);
            }
        } else {
            f(arg);
        }
    }
};

const noop = () => {
    /* deliberately quiet */
};

/**
 * The logger used when the config doesn't provide one.
 *
 * A library shouldn't write to stdout on every query, so debug and info
 * (which is where queries are logged) are dropped, and only warnings and
 * errors reach the console. To see queries, pass a logger that keeps
 * debug, e.g. `pino({ level: "debug" })`.
 */
export const defaultLogger: Logger = {
    debug: noop,
    info: noop,
    warn(...args: unknown[]) {
        log(console.warn, args);
    },
    error(...args: unknown[]) {
        log(console.error, args);
    },
};
