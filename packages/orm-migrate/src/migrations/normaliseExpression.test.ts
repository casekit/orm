import { describe, expect, test } from "vitest";

import { normaliseExpression } from "./normaliseExpression.js";

describe("normaliseExpression", () => {
    test.for([
        ["lower(title)", "lower(title)"],
        ["  lower( title )\n", "lower( title )"],
        ["(a + b)", "a + b"],
        ["((a + b))", "a + b"],
        ["(a) + (b)", "(a) + (b)"],
        ["(a + b) * (c + d)", "(a + b) * (c + d)"],
        ["(a || ')' || b)", "a || ')' || b"],
        ["('(' || b) || ')'", "('(' || b) || ')'"],
        ["a\n    +   b", "a + b"],
        ["a || '  ' || b", "a || '  ' || b"],
        ['"two  words" || x', '"two  words" || x'],
    ])("%s -> %s", ([input, expected]) => {
        expect(normaliseExpression(input!)).toBe(expected);
    });
});
