import { DeepReadonly } from "ts-essentials";
import { assertType, describe, expectTypeOf, test } from "vitest";

import { models } from "@casekit/orm-fixtures";
import { sql } from "@casekit/sql";

import { orm } from "../orm.js";
import { ConflictRefs, OnConflictClause } from "../types/OnConflictClause.js";

const db = orm({ models });

describe("createOne types", () => {
    test("values is required", () => {
        assertType(
            db.createOne(
                "post",
                // @ts-expect-error - values is required
                {},
            ),
        );
    });

    test("values must match model fields", () => {
        assertType(
            db.createOne("post", {
                values: {
                    // @ts-expect-error - wrong is not a column
                    wrong: "value",
                },
            }),
        );
    });

    test("returning fields must exist on model", () => {
        assertType(
            db.createOne("post", {
                values: {
                    title: "test",
                    content: "content",
                    authorId: 123,
                },
                returning: [
                    // @ts-expect-error - wrong is not a column
                    "wrong",
                ],
            }),
        );
    });

    test("missing required fields", () => {
        assertType(
            db.createOne("post", {
                // @ts-expect-error - missing required fields
                values: {
                    title: "test",
                },
            }),
        );
    });

    test("valid create params with returning clause", async () => {
        expectTypeOf(
            await db.createOne("post", {
                values: {
                    title: "test",
                    content: "content",
                    authorId: 123,
                },
                returning: ["id", "title"],
                onConflict: {
                    do: "nothing",
                },
            }),
        ).toEqualTypeOf<DeepReadonly<{ id: number; title: string }> | null>();
    });

    test("upsert without where returns a row", async () => {
        expectTypeOf(
            await db.createOne("user", {
                values: {
                    name: "test",
                    email: "test@example.com",
                    role: "user",
                },
                onConflict: { do: "update", target: ["id"], set: ["name"] },
                returning: ["id"],
            }),
        ).toEqualTypeOf<DeepReadonly<{ id: number }>>();
    });

    test("upsert with where may return null", async () => {
        expectTypeOf(
            await db.createOne("user", {
                values: {
                    name: "test",
                    email: "test@example.com",
                    role: "user",
                },
                onConflict: {
                    do: "update",
                    target: ["id"],
                    set: ({ excluded }) => ({ name: excluded.name }),
                    where: ({ existing }) => sql`${existing.role} = 'user'`,
                },
                returning: ["id"],
            }),
        ).toEqualTypeOf<DeepReadonly<{ id: number }> | null>();
    });

    test("an onConflict typed as the whole union may return null", async () => {
        const onConflict: OnConflictClause<(typeof models)["user"]> = {
            do: "update",
            target: ["id"],
            set: ["name"],
        };
        expectTypeOf(
            await db.createOne("user", {
                values: {
                    name: "test",
                    email: "test@example.com",
                    role: "user",
                },
                onConflict,
                returning: ["id"],
            }),
        ).toEqualTypeOf<DeepReadonly<{ id: number }> | null>();
    });

    test("an optional where may return null", async () => {
        const where =
            Math.random() > 0.5
                ? ({ existing }: ConflictRefs<(typeof models)["user"]>) =>
                      sql`${existing.role} = 'user'`
                : undefined;
        expectTypeOf(
            await db.createOne("user", {
                values: {
                    name: "test",
                    email: "test@example.com",
                    role: "user",
                },
                onConflict: {
                    do: "update",
                    target: ["id"],
                    set: ["name"],
                    where,
                },
                returning: ["id"],
            }),
        ).toEqualTypeOf<DeepReadonly<{ id: number }> | null>();
    });

    test("set accepts deeply readonly values, such as arrays from a find", async () => {
        const tags: readonly string[] = ["a", "b"];
        await db.createOne("post", {
            values: { title: "test", content: "content", authorId: 1 },
            onConflict: { do: "update", target: ["id"], set: { tags } },
        });
    });

    test("upsert target and set only accept the model's fields", async () => {
        await db.createOne("user", {
            values: { name: "test", email: "test@example.com", role: "user" },
            // @ts-expect-error - "nope" is not a field of user
            onConflict: { do: "update", target: ["nope"], set: ["name"] },
        });
        await db.createOne("user", {
            values: { name: "test", email: "test@example.com", role: "user" },
            // @ts-expect-error - "nope" is not a field of user
            onConflict: { do: "update", target: ["id"], set: ["nope"] },
        });
        await db.createOne("user", {
            values: { name: "test", email: "test@example.com", role: "user" },
            onConflict: {
                do: "update",
                target: ["id"],
                // @ts-expect-error - role must be "user" | "admin" or SQL
                set: { role: "superuser" },
            },
        });
    });

    test("valid create params without returning clause", async () => {
        expectTypeOf(
            await db.createOne("user", {
                values: {
                    name: "test",
                    email: "test@example.com",
                    role: "user",
                },
                onConflict: {
                    do: "nothing",
                },
            }),
        ).toEqualTypeOf<DeepReadonly<number>>();
    });

    test("works with enum fields", async () => {
        expectTypeOf(
            await db.createOne("user", {
                values: {
                    name: "test",
                    email: "test@example.com",
                    role: "user",
                },
                returning: ["id"],
            }),
        ).toEqualTypeOf<DeepReadonly<{ id: number }>>();
    });

    test("enum fields are returned as enum types", async () => {
        expectTypeOf(
            await db.createOne("user", {
                values: {
                    name: "test",
                    email: "test@example.com",
                    role: "user",
                },
                returning: ["id", "role", "deletedAt"],
            }),
        ).toEqualTypeOf<
            DeepReadonly<{
                id: number;
                role: "user" | "admin";
                deletedAt: Date | null;
            }>
        >();
    });

    test("handles array fields", async () => {
        expectTypeOf(
            await db.createOne("post", {
                values: {
                    title: "test",
                    content: "test content",
                    authorId: 123,
                    tags: ["test", "example"],
                },
                returning: ["id", "tags"],
            }),
        ).toEqualTypeOf<
            DeepReadonly<{
                id: number;
                tags: string[];
            }>
        >();
    });

    test("handles json fields", async () => {
        expectTypeOf(
            await db.createOne("post", {
                values: {
                    title: "test",
                    content: "test content",
                    authorId: 123,
                    metadata: {
                        foo: "b",
                        bar: [
                            { baz: "good", quux: true },
                            { baz: "bad", quux: false },
                        ],
                    },
                },
                returning: ["id", "metadata"],
            }),
        ).toEqualTypeOf<
            DeepReadonly<{
                id: number;
                metadata: {
                    foo: "a" | "b" | "c";
                    bar: {
                        baz: "good" | "bad" | "indifferent";
                        quux: boolean;
                    }[];
                };
            }>
        >();
    });
});
