import { describe, expect, test, vi } from "vitest";

import { normalizeConfig } from "@casekit/orm-config";
import { models } from "@casekit/orm-fixtures";
import { sql } from "@casekit/sql";

import { mockLogger } from "../tests/util/logger.js";
import { logQuery } from "./logQuery.js";

describe("logQuery", () => {
    test("only pretty-prints the SQL if the logger reads it", () => {
        const statement = sql`SELECT ${1}`;
        const pretty = vi.spyOn(statement, "pretty", "get");
        const config = normalizeConfig({
            models,
            logger: { ...mockLogger(), debug: vi.fn() },
        });

        logQuery(config, "Executing findMany", statement);
        expect(pretty).not.toHaveBeenCalled();

        const logger = mockLogger();
        logQuery({ ...config, logger }, "Executing findMany", statement);
        const details = logger.logs.debug[0]?.args[0] as { sql: string };
        expect(details.sql).toBe("SELECT\n    $1");
        expect(pretty).toHaveBeenCalledTimes(1);
    });
});
