import { NormalizedConfig } from "@casekit/orm-config";
import { SQLStatement } from "@casekit/sql";

/**
 * Log a query at debug level. Bound values are only included when the
 * config opts in with `logQueryValues`, as they are usually user data.
 */
export const logQuery = (
    config: NormalizedConfig,
    message: string,
    statement: SQLStatement,
) => {
    config.logger.debug(message, {
        sql: statement.pretty,
        ...(config.logQueryValues ? { values: statement.values } : {}),
    });
};
