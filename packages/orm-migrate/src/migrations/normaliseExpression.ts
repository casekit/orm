/**
 * Put a SQL expression into a canonical form for comparison: whitespace
 * outside quotes collapsed and redundant outer parentheses removed.
 *
 * Only for comparing: it doesn't understand dollar quoting, E'' escapes
 * or comments, so the result may not mean the same as the input. At worst
 * that makes two expressions look different when they aren't. Migrations
 * always emit the expression as written.
 *
 * Postgres prints generated column expressions back in its own form
 * (`a + b` comes back as `(a + b)`), so without this the same expression
 * written slightly differently in the config would look changed on every
 * diff. It can't undo everything Postgres does (added casts such as
 * `' '::text`, for instance), so expressions are best written the way
 * Postgres prints them.
 */
export const normaliseExpression = (expression: string): string => {
    let result = collapseWhitespace(expression).trim();
    while (wrappedInParens(result)) {
        result = result.slice(1, -1).trim();
    }
    return result;
};

const collapseWhitespace = (expression: string): string => {
    let result = "";
    let quote: string | null = null;
    for (const char of expression) {
        if (quote) {
            if (char === quote) quote = null;
            result += char;
        } else if (/\s/.test(char)) {
            if (!result.endsWith(" ")) result += " ";
        } else {
            if (char === "'" || char === '"') quote = char;
            result += char;
        }
    }
    return result;
};

/**
 * Is the whole expression one parenthesised group? `(a) + (b)` starts and
 * ends with parentheses but isn't, so track depth rather than just looking
 * at the ends. Parentheses inside string literals and quoted identifiers
 * are skipped.
 */
const wrappedInParens = (expression: string): boolean => {
    if (!expression.startsWith("(") || !expression.endsWith(")")) {
        return false;
    }
    let depth = 0;
    let quote: string | null = null;
    for (let i = 0; i < expression.length; i++) {
        const char = expression[i];
        if (quote) {
            if (char === quote) quote = null;
            continue;
        }
        if (char === "'" || char === '"') {
            quote = char;
        } else if (char === "(") {
            depth++;
        } else if (char === ")") {
            depth--;
            // Closed the opening paren before the end: not one group.
            if (depth === 0 && i < expression.length - 1) return false;
        }
    }
    return depth === 0;
};
