import { describe, expect, test } from "vitest";

import { unindent } from "@casekit/unindent";

import { pretty } from "./pretty.js";
import { sql } from "./sql.js";

describe("pretty", () => {
    test("formats a statement", () => {
        expect(pretty(sql`select id, name from users where id = ${1}`))
            .toBe(unindent`
                select
                    id,
                    name
                from
                    users
                where
                    id = $1
            `);
    });

    test("formats SQL text", () => {
        expect(pretty("select 1")).toBe("select\n    1");
    });
});
