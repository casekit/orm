import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { orm, sql } from "@casekit/orm";
import { SQLStatement } from "@casekit/sql";

import { generate } from "./generate.js";

const schema = "migrate-generate-modelled-test";

const makeDb = () =>
    orm({
        schema,
        models: {
            team: { fields: { id: { type: "text", primaryKey: true } } },
            profile: {
                fields: {
                    id: { type: "text", primaryKey: true },
                    userId: { column: "user_id", type: "text" },
                    teamId: {
                        column: "team_id",
                        type: "text",
                        references: { model: "team", field: "id" },
                    },
                },
            },
        },
    });

const withDb = async <T>(fn: (db: ReturnType<typeof makeDb>) => Promise<T>) => {
    const conn = makeDb();
    await conn.connect();
    try {
        return await fn(conn);
    } finally {
        await conn.close();
    }
};

describe("generate only manages tables that have models", () => {
    beforeEach(async () => {
        await withDb(async (db) => {
            await db.query`DROP SCHEMA IF EXISTS "migrate-generate-modelled-test" CASCADE;`;
            await db.query`CREATE SCHEMA "migrate-generate-modelled-test";`;
            // "user" and "session" have no models (owned by another tool, or
            // their models were deleted). "profile" has a model plus a
            // hand-written foreign key to "user", which no model can declare.
            await db.query`
                CREATE TABLE "migrate-generate-modelled-test"."user" (id text PRIMARY KEY);
                CREATE TABLE "migrate-generate-modelled-test"."session" (
                    id text PRIMARY KEY,
                    user_id text NOT NULL REFERENCES "migrate-generate-modelled-test"."user" (id)
                );
                CREATE TABLE "migrate-generate-modelled-test"."team" (id text PRIMARY KEY);
                CREATE TABLE "migrate-generate-modelled-test"."profile" (
                    id text PRIMARY KEY,
                    user_id text NOT NULL
                        CONSTRAINT profile_user_fk REFERENCES "migrate-generate-modelled-test"."user" (id),
                    team_id text NOT NULL
                );
            `;
        });
    });

    afterEach(async () => {
        await withDb(async (db) => {
            await db.query`DROP SCHEMA IF EXISTS "migrate-generate-modelled-test" CASCADE;`;
        });
    });

    test("leaves tables without models, and foreign keys to them, alone", async () => {
        const result = await withDb(generate);

        expect(result?.sql).not.toContain(`"${schema}"."user"`);
        expect(result?.sql).not.toContain(`"${schema}"."session"`);
        expect(result?.sql).not.toContain("profile_user_fk");
    });

    test("still manages the modelled tables", async () => {
        const result = await withDb(generate);

        // the profile → team foreign key is in the config but not the
        // database, so it's the one change to make
        expect(result?.operations.map((op) => op.type)).toEqual([
            "addForeignKey",
        ]);
    });
});

describe("generate with check constraints", () => {
    const checksSchema = "migrate-generate-checks-test";

    const makeChecksDb = (
        checks: { name: string; expression: SQLStatement }[],
        extraFields: Record<string, { type: "smallint" }> = {},
    ) =>
        orm({
            schema: checksSchema,
            models: {
                review: {
                    fields: {
                        id: { type: "serial", primaryKey: true },
                        rating: { type: "smallint" },
                        ...extraFields,
                    },
                    checks,
                },
            },
        });

    const withChecksDb = async <T>(
        db: ReturnType<typeof makeChecksDb>,
        fn: (db: ReturnType<typeof makeChecksDb>) => Promise<T>,
    ) => {
        await db.connect();
        try {
            return await fn(db);
        } finally {
            await db.close();
        }
    };

    const ratingCheck = {
        name: "review_rating_check",
        expression: sql`rating BETWEEN 1 AND 10`,
    };

    beforeEach(async () => {
        await withChecksDb(makeChecksDb([]), async (db) => {
            await db.query`DROP SCHEMA IF EXISTS "migrate-generate-checks-test" CASCADE;`;
        });
    });

    afterEach(async () => {
        await withChecksDb(makeChecksDb([]), async (db) => {
            await db.query`DROP SCHEMA IF EXISTS "migrate-generate-checks-test" CASCADE;`;
        });
    });

    const generateAndApply = (db: ReturnType<typeof makeChecksDb>) =>
        withChecksDb(db, async (db) => {
            const result = await generate(db);
            if (result) await db.query(new SQLStatement(result.sql));
            return result;
        });

    test("creates a new table's checks, and then sees no changes", async () => {
        const first = await generateAndApply(makeChecksDb([ratingCheck]));
        expect(first?.sql).toContain(
            'CONSTRAINT "review_rating_check" CHECK (rating BETWEEN 1 AND 10)',
        );

        // Postgres stores the check as ((rating >= 1) AND (rating <= 10)),
        // which mustn't count as a change.
        const second = await generateAndApply(makeChecksDb([ratingCheck]));
        expect(second).toBeNull();
    });

    test("sees no changes to a table with a check but no columns", async () => {
        const makeDb = () =>
            orm({
                schema: checksSchema,
                models: {
                    review: {
                        fields: {},
                        checks: [
                            { name: "review_check", expression: sql`TRUE` },
                        ],
                    },
                },
            }) as unknown as ReturnType<typeof makeChecksDb>;

        const first = await generateAndApply(makeDb());
        expect(first?.sql).toContain('CONSTRAINT "review_check" CHECK (TRUE)');
        expect(await generateAndApply(makeDb())).toBeNull();
    });

    test("drops the last check from a table with no columns", async () => {
        const withChecks = (
            checks: { name: string; expression: SQLStatement }[],
        ) =>
            orm({
                schema: checksSchema,
                models: { review: { fields: {}, checks } },
            }) as unknown as ReturnType<typeof makeChecksDb>;
        const check = { name: "review_check", expression: sql`true` };

        await generateAndApply(withChecks([check]));
        const result = await generateAndApply(withChecks([]));
        expect(result?.operations.map((op) => op.type)).toEqual([
            "dropCheckConstraint",
        ]);
        expect(await generateAndApply(withChecks([]))).toBeNull();
    });

    test("adds and drops checks on an existing table", async () => {
        await generateAndApply(makeChecksDb([ratingCheck]));

        const scoreCheck = {
            name: "review_score_check",
            expression: sql`score > 0`,
        };
        const result = await generateAndApply(
            makeChecksDb([scoreCheck], { score: { type: "smallint" } }),
        );
        expect(result?.operations.map((op) => op.type)).toEqual([
            "addColumn",
            "dropCheckConstraint",
            "addCheckConstraint",
        ]);
        expect(result?.warnings.map((w) => w.level)).toEqual(["cautious"]);

        const again = await generateAndApply(
            makeChecksDb([scoreCheck], { score: { type: "smallint" } }),
        );
        expect(again).toBeNull();
    });

    test("drops a check before dropping the column it uses", async () => {
        const scoreCheck = {
            name: "review_score_check",
            expression: sql`score > 0`,
        };
        await generateAndApply(
            makeChecksDb([scoreCheck], { score: { type: "smallint" } }),
        );

        // Postgres drops the check with the column, so the DROP CONSTRAINT
        // has to come first for the migration to apply.
        const result = await generateAndApply(makeChecksDb([]));
        expect(result?.operations.map((op) => op.type)).toEqual([
            "dropCheckConstraint",
            "dropColumn",
        ]);
    });

    test("drops a check before changing the type of the column it uses", async () => {
        const positive = {
            name: "review_score_check",
            expression: sql`score > 0`,
        };
        await generateAndApply(
            makeChecksDb([positive], { score: { type: "smallint" } }),
        );

        // With the type change first, Postgres would fail re-checking
        // text > integer.
        const result = await generateAndApply(
            orm({
                schema: checksSchema,
                models: {
                    review: {
                        fields: {
                            id: { type: "serial", primaryKey: true },
                            rating: { type: "smallint" },
                            score: { type: "text" },
                        },
                    },
                },
            }),
        );
        expect(result?.operations.map((op) => op.type)).toEqual([
            "dropCheckConstraint",
            "alterColumn",
        ]);
    });

    test("doesn't see a changed expression under the same name", async () => {
        await generateAndApply(makeChecksDb([ratingCheck]));

        const result = await generateAndApply(
            makeChecksDb([
                {
                    name: "review_rating_check",
                    expression: sql`rating BETWEEN 1 AND 5`,
                },
            ]),
        );
        expect(result).toBeNull();
    });
});
