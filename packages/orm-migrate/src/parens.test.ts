import { describe, expect, test } from "vitest";

import { firstParenthesised, stripOuterParens } from "./parens.js";

describe("firstParenthesised", () => {
    test.for<[string, string | null]>([
        ["USING btree (a, lower(b)) WHERE (c)", "a, lower(b)"],
        [`ON "odd (name" USING btree ("a)")`, `"a)"`],
        [`("say ""(""", b)`, `"say ""(""", b`],
        ["(coalesce(a, ')'))", "coalesce(a, ')')"],
        ["(a", null],
        ["a", null],
    ])("%s", ([text, expected]) => {
        expect(firstParenthesised(text)).toBe(expected);
    });
});

describe("stripOuterParens", () => {
    test.for<[string, string]>([
        ["(a AND b)", "a AND b"],
        ["(a) AND (b)", "(a) AND (b)"],
        ["((a) AND (b))", "(a) AND (b)"],
        [`("a)" IS NULL)`, `"a)" IS NULL`],
        [`("a(" = 1) OR ("b)" = 2)`, `("a(" = 1) OR ("b)" = 2)`],
        ["(a = '(') OR (b = ')')", "(a = '(') OR (b = ')')"],
        ["(a = 'it''s)')", "a = 'it''s)'"],
        ["a", "a"],
        ["(a", "(a"],
    ])("%s", ([text, expected]) => {
        expect(stripOuterParens(text)).toBe(expected);
    });
});
