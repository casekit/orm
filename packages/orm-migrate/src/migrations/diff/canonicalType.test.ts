import { describe, expect, test } from "vitest";

import { canonicalType } from "./canonicalType.js";

describe("canonicalType", () => {
    test.each([
        ["timestamptz", "timestamp with time zone"],
        ["timestamp", "timestamp without time zone"],
        ["timetz", "time with time zone"],
        ["time", "time without time zone"],
        ["int", "integer"],
        ["int4", "integer"],
        ["int2", "smallint"],
        ["int8", "bigint"],
        ["float4", "real"],
        ["float8", "double precision"],
        ["float", "double precision"],
        ["bool", "boolean"],
        ["decimal", "numeric"],
        ["varbit", "bit varying"],
        ["serial4", "serial"],
    ])("%s and %s are the same type", (alias, name) => {
        expect(canonicalType(alias)).toBe(canonicalType(name));
    });

    test("ignores case and extra whitespace", () => {
        expect(canonicalType("  TIMESTAMP   WITH TIME ZONE ")).toBe(
            canonicalType("timestamptz"),
        );
    });

    test("keeps type modifiers", () => {
        expect(canonicalType("varchar(50)")).toBe(
            canonicalType("character varying(50)"),
        );
        expect(canonicalType("varchar(50)")).not.toBe(
            canonicalType("varchar(60)"),
        );
        expect(canonicalType("numeric(10, 2)")).toBe(
            canonicalType("decimal(10,2)"),
        );
        expect(canonicalType("timestamp(3) with time zone")).toBe(
            canonicalType("timestamptz(3)"),
        );
    });

    test("bare bpchar is unlimited, so it isn't char(1)", () => {
        expect(canonicalType("bpchar")).not.toBe(canonicalType("char(1)"));
        expect(canonicalType("bpchar")).toBe(canonicalType("BPCHAR"));
        expect(canonicalType("bpchar(5)")).toBe(canonicalType("char(5)"));
    });

    test("float(p) is real up to 24 bits of precision, double precision above", () => {
        expect(canonicalType("float(1)")).toBe(canonicalType("real"));
        expect(canonicalType("float(24)")).toBe(canonicalType("real"));
        expect(canonicalType("float(25)")).toBe(
            canonicalType("double precision"),
        );
        expect(canonicalType("FLOAT (53)")).toBe(canonicalType("float8"));
    });

    test("a bare char is char(1)", () => {
        expect(canonicalType("char")).toBe(canonicalType("char(1)"));
        expect(canonicalType("character")).toBe(canonicalType("bpchar(1)"));
    });

    test("a bare bit is bit(1)", () => {
        expect(canonicalType("bit")).toBe(canonicalType("bit(1)"));
        expect(canonicalType("bit varying")).not.toBe(canonicalType("bit(1)"));
    });

    test.for([
        // [as a model might write it, as format_type writes it]
        ["timestamptz(3)", "timestamp(3) with time zone"],
        ["timestamp(6)", "timestamp(6) without time zone"],
        ["time(2)", "time(2) without time zone"],
        ["timetz(2)", "time(2) with time zone"],
        ["numeric(10, 2)", "numeric(10,2)"],
        ["decimal(10,2)", "numeric(10,2)"],
        ["varchar(20)[]", "character varying(20)[]"],
        ["char(5)", "character(5)"],
        ["bit", "bit(1)"],
        ["varbit(8)", "bit varying(8)"],
        ["interval day to second(2)", "interval day to second(2)"],
        ["citext", "citext"],
        ["vector(384)", "vector(384)"],
    ])("%s matches format_type's %s", ([model, pulled]) => {
        expect(canonicalType(model!)).toBe(canonicalType(pulled!));
    });

    test("numeric(p) is numeric(p,0)", () => {
        expect(canonicalType("numeric(10)")).toBe(
            canonicalType("numeric(10,0)"),
        );
        expect(canonicalType("decimal(10)")).toBe(
            canonicalType("numeric(10,0)"),
        );
        expect(canonicalType("numeric(10)")).not.toBe(
            canonicalType("numeric(10,2)"),
        );
    });

    test("keeps the case and spacing of quoted identifiers", () => {
        expect(canonicalType('app."Mood"')).not.toBe(
            canonicalType('app."mood"'),
        );
        expect(canonicalType('"My Type"')).not.toBe(
            canonicalType('"my  type"'),
        );
        expect(canonicalType('APP."Mood"[]')).toBe('app."Mood"[]');
    });

    test("normalises the modifiers of qualified and quoted types", () => {
        expect(canonicalType("app.vector( 384 )")).toBe(
            canonicalType("app.vector(384)"),
        );
        expect(canonicalType('"my app"."Vec(tor)"( 3 )')).toBe(
            '"my app"."Vec(tor)"(3)',
        );
        expect(canonicalType('"my app"."Vec(tor)"')).toBe(
            '"my app"."Vec(tor)"',
        );
    });

    test("type modifiers still distinguish types", () => {
        expect(canonicalType("vector(384)")).not.toBe(
            canonicalType("vector(512)"),
        );
        expect(canonicalType("timestamptz(3)")).not.toBe(
            canonicalType("timestamp with time zone"),
        );
    });

    test("canonicalises array element types and keeps dimensions", () => {
        expect(canonicalType("int4[]")).toBe(canonicalType("integer[]"));
        expect(canonicalType("timestamptz[][]")).toBe(
            canonicalType("timestamp with time zone[][]"),
        );
        expect(canonicalType("integer[]")).not.toBe(
            canonicalType("integer[][]"),
        );
        expect(canonicalType("varchar(20)[]")).toBe(
            canonicalType("character varying(20)[]"),
        );
    });

    test("handles array suffixes with sizes and spaces", () => {
        expect(canonicalType("int4 [3] [ ]")).toBe("integer[][]");
        expect(canonicalType("text]")).toBe("text]");
    });

    test("stays fast on pathological bracket input", () => {
        const start = performance.now();
        canonicalType("[" + " ][".repeat(5000));
        expect(performance.now() - start).toBeLessThan(500);
    });

    test("leaves types named after object properties alone", () => {
        expect(canonicalType("constructor")).toBe("constructor");
        expect(canonicalType("__proto__")).toBe("__proto__");
    });

    test("leaves distinct types distinct", () => {
        expect(canonicalType("timestamptz")).not.toBe(
            canonicalType("timestamp"),
        );
        expect(canonicalType("integer")).not.toBe(canonicalType("bigint"));
        expect(canonicalType("serial")).not.toBe(canonicalType("integer"));
        expect(canonicalType("text")).toBe("text");
        expect(canonicalType("citext")).toBe("citext");
    });
});
