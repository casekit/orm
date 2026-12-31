/**
 * The parentheses in some SQL as Postgres prints it, leaving out any inside
 * quoted identifiers or string literals, with the depth after each one.
 */
const findParens = (text: string): { at: number; depth: number }[] => {
    const parens: { at: number; depth: number }[] = [];
    let depth = 0;
    // A doubled quote closes and reopens the quoted part, so needs no
    // special handling.
    let quote: string | null = null;
    for (let at = 0; at < text.length; at++) {
        const char = text[at]!;
        if (quote) {
            if (char === quote) quote = null;
        } else if (char === "'" || char === '"') {
            quote = char;
        } else if (char === "(") {
            parens.push({ at, depth: ++depth });
        } else if (char === ")") {
            parens.push({ at, depth: --depth });
        }
    }
    return parens;
};

/**
 * The text inside the first pair of parentheses, or null if there isn't one.
 */
export const firstParenthesised = (text: string): string | null => {
    const parens = findParens(text);
    const close = parens.find(({ depth }) => depth === 0);
    if (!close) return null;
    return text.slice(parens[0]!.at + 1, close.at);
};

/**
 * Remove one pair of parentheses wrapping the whole of an expression, as
 * Postgres adds around an index predicate: "(a AND b)" becomes "a AND b",
 * but "(a) AND (b)" is left alone.
 */
export const stripOuterParens = (expression: string): string => {
    const trimmed = expression.trim();
    if (!trimmed.startsWith("(")) return trimmed;
    const close = findParens(trimmed).find(({ depth }) => depth === 0);
    if (close?.at !== trimmed.length - 1) return trimmed;
    return trimmed.slice(1, -1).trim();
};
