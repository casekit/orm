import { describe, expect, test } from "vitest";

import { normalizeConfig } from "@casekit/orm-config";
import { models } from "@casekit/orm-fixtures";
import { sql } from "@casekit/sql";

import { mockLogger } from "../tests/util/logger.js";
import { logQuery } from "./logQuery.js";

describe("logQuery", () => {
    const statement = sql`SELECT * FROM users WHERE email = ${"a@example.com"}`;

    test("logs the SQL as a plain string at debug, without values", () => {
        const logger = mockLogger();
        logQuery(normalizeConfig({ models, logger }), "Executing x", statement);

        expect(logger.logs.info).toEqual([]);
        expect(logger.logs.debug).toEqual([
            { message: "Executing x", args: [{ sql: statement.pretty }] },
        ]);
    });

    test("includes values when logQueryValues is set", () => {
        const logger = mockLogger();
        logQuery(
            normalizeConfig({ models, logger, logQueryValues: true }),
            "Executing x",
            statement,
        );

        expect(logger.logs.debug).toEqual([
            {
                message: "Executing x",
                args: [{ sql: statement.pretty, values: ["a@example.com"] }],
            },
        ]);
    });
});
