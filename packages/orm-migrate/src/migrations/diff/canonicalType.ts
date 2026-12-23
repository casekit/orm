/**
 * Postgres accepts several spellings for many built-in types
 * (`timestamptz` and `timestamp with time zone`, `int4` and `integer`, …).
 * Models use whichever spelling their author prefers, while a pulled
 * column reports information_schema's spelling. Comparing the raw strings
 * made every aliased column look changed on every `generate`.
 *
 * `canonicalType` maps a type to one spelling, for comparison only: the
 * generated SQL keeps the type as the model wrote it.
 */

// A Map, not an object: a custom type can be called "constructor".
const ALIASES = new Map<string, string>([
    ["int", "integer"],
    ["int4", "integer"],
    ["int2", "smallint"],
    ["int8", "bigint"],
    ["float4", "real"],
    ["float", "double precision"],
    ["float8", "double precision"],
    ["bool", "boolean"],
    ["decimal", "numeric"],
    ["timestamptz", "timestamp with time zone"],
    ["timestamp", "timestamp without time zone"],
    ["timetz", "time with time zone"],
    ["time", "time without time zone"],
    ["varchar", "character varying"],
    ["char", "character"],
    ["varbit", "bit varying"],
    ["serial4", "serial"],
    ["serial2", "smallserial"],
    ["serial8", "bigserial"],
]);

const alias = (name: string): string => ALIASES.get(name.trim()) ?? name.trim();

/**
 * Peel trailing `[]` / `[n]` groups off a type. Done with a loop rather
 * than one regex, which backtracks exponentially on input like `[ ][ ][`.
 */
const splitArray = (type: string): { element: string; dimensions: number } => {
    let element = type;
    let dimensions = 0;
    for (;;) {
        const trimmed = element.trimEnd();
        if (!trimmed.endsWith("]")) break;
        const open = trimmed.lastIndexOf("[");
        if (open < 0 || !/^\s*\d*\s*$/.test(trimmed.slice(open + 1, -1))) break;
        element = trimmed.slice(0, open);
        dimensions++;
    }
    return { element, dimensions };
};

/**
 * Lower-case the type and collapse whitespace, except inside double
 * quotes: `app."Mood"` and `app."mood"` are different types.
 */
const normalise = (type: string): string =>
    type
        .trim()
        .split('"')
        .map((part, i) =>
            i % 2 === 0 ? part.toLowerCase().replace(/\s+/g, " ") : part,
        )
        .join('"');

export const canonicalType = (type: string): string => {
    const normalised = normalise(type);

    // Arrays: canonicalise the element type, keep the dimensions.
    const { element, dimensions } = splitArray(normalised);
    if (dimensions > 0) {
        return canonicalType(element) + "[]".repeat(dimensions);
    }

    // float(p) picks a type by precision and keeps no modifier: 1–24 is
    // real, 25–53 is double precision.
    const float = /^float\s*\(\s*(\d+)\s*\)$/.exec(normalised);
    if (float) {
        return Number(float[1]) <= 24 ? "real" : "double precision";
    }

    // Type modifiers: varchar(50), numeric(10, 2), timestamp(3) with time
    // zone. Only used for comparison, so the modifier goes at the end.
    // The name may be schema-qualified and quoted: app.vector(384),
    // "my schema"."My(Type)"(3).
    const modified =
        /^((?:[a-z0-9_ .]|"[^"]*")+?)\s*\(\s*([^)]*?)\s*\)([^"]*)$/.exec(
            normalised,
        );
    if (modified) {
        const args = modified[2]!
            .split(",")
            .map((a) => a.trim())
            .join(",");
        const name = modified[1]! + modified[3]!;
        // bpchar(n) is character(n); bare bpchar (below) is unlimited.
        const canonicalName = name === "bpchar" ? "character" : alias(name);
        // numeric(p) means numeric(p,0), which is how format_type writes it.
        if (canonicalName === "numeric" && /^\d+$/.test(args)) {
            return `numeric(${args},0)`;
        }
        return `${canonicalName}(${args})`;
    }

    const name = alias(normalised);
    // A bare char is char(1), and a bare bit is bit(1): format_type spells
    // them that way. Bare bpchar has no limit, so it stays bpchar.
    if (name === "character") return "character(1)";
    if (name === "bit") return "bit(1)";
    return name;
};
