import { NormalizedConfig } from "@casekit/orm-config";
import { SQLStatement } from "@casekit/sql";

/**
 * Log a query at debug level. Bound values are only included when the
 * config opts in with `logQueryValues`, as they are usually user data.
 *
 * `sql` is a getter so that the statement is only pretty-printed if the
 * logger actually reads it: a logger that drops debug never pays for
 * formatting.
 */
export const logQuery = (
    config: NormalizedConfig,
    message: string,
    statement: SQLStatement,
) => {
    config.logger.debug(message, {
        get sql() {
            return statement.pretty;
        },
        ...(config.logQueryValues ? { values: statement.values } : {}),
    });
};
