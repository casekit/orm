---
sidebar_position: 2
---

# Configuration

Complete reference for ORM configuration options.

## Config Interface

```typescript
import type { Config } from "@casekit/orm";

const config = {
    models: { /* ... */ },
    // ... other options
} satisfies Config;
```

## Options

### models (required)

Object containing all model definitions:

```typescript
import { author, book, tag } from "./models";

const config = {
    models: { author, book, tag },
} satisfies Config;
```

### schema

Default PostgreSQL schema for all models:

```typescript
const config = {
    models,
    schema: "public",  // Default: undefined (uses PostgreSQL default)
} satisfies Config;
```

Individual models can override this with their own `schema` property.

### connection

PostgreSQL connection configuration:

```typescript
const config = {
    models,
    connection: {
        host: "localhost",
        port: 5432,
        database: "myapp",
        user: "postgres",
        password: "password",
        ssl: true,  // or { rejectUnauthorized: false }
    },
} satisfies Config;
```

Or use a connection string:

```typescript
const config = {
    models,
    connection: {
        connectionString: "postgresql://user:pass@host:5432/db",
    },
} satisfies Config;
```

Or pass an existing `pg.Pool` to share one pool with the rest of your app (for example an auth library that also needs one):

```typescript
import pg from "pg";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

const config = {
    models,
    connection: pool,
} satisfies Config;
```

The ORM uses the pool for queries and transactions, but doesn't own it: `db.close()` leaves the pool open, and you end it yourself with `pool.end()`. A shared pool can't be combined with `pool: false`.

### pool

Enable connection pooling:

```typescript
const config = {
    models,
    pool: true,  // Default: true
} satisfies Config;
```

With pool options:

```typescript
const config = {
    models,
    connection: {
        database: "myapp",
        max: 20,                    // Max connections
        idleTimeoutMillis: 30000,   // Close idle connections after 30s
        connectionTimeoutMillis: 2000, // Connection timeout
    },
    pool: true,
} satisfies Config;
```

### naming

Transform field and model names for database columns/tables:

```typescript
import { snakeCase } from "es-toolkit";

const config = {
    models,
    naming: {
        column: snakeCase,  // authorId → author_id
        table: snakeCase,   // userProfile → user_profile
    },
} satisfies Config;
```

### extensions

PostgreSQL extensions to create, by name or as `{ name, schema }`:

```typescript
const config = {
    models,
    extensions: ["uuid-ossp", { name: "pg_trgm", schema: "public" }],
} satisfies Config;
```

An extension is installed once per database, in a single schema. `schema`
says where to create it; leave it out and PostgreSQL chooses (the schema
named in the extension's control file, otherwise the first schema on the
`search_path`, normally `public`). It doesn't have to be one of your models'
schemas, but it must already exist.

`db push` creates each extension, and migrations create any that are
missing. Migrations look extensions up by name only, wherever they're
installed: an extension that already exists in another schema isn't
created again or moved. Migrations never drop an extension that isn't
listed, including one you remove from this list; drop it by hand in a
migration if you mean to.

### operators

Custom WHERE operators:

```typescript
import { sql } from "@casekit/sql";

const $contains = Symbol("contains");

const config = {
    models,
    operators: {
        where: {
            [$contains]: (meta, value) =>
                sql`${meta.column} @> ${value}`,
        },
    },
} satisfies Config;

// Usage
const posts = await db.findMany("post", {
    select: ["id", "title"],
    where: {
        tags: { [$contains]: ["typescript", "orm"] },
    },
});
```

### logger

Custom logger for query debugging:

```typescript
const config = {
    models,
    logger: {
        debug: (...args) => console.debug(...args),
        info: (...args) => console.info(...args),
        warn: (...args) => console.warn(...args),
        error: (...args) => console.error(...args),
    },
} satisfies Config;
```

Or use pino:

```typescript
import pino from "pino";

const config = {
    models,
    logger: pino({ level: "debug" }),
} satisfies Config;
```

## Environment-Based Configuration

```typescript
const config = {
    models,
    connection: {
        host: process.env.DB_HOST || "localhost",
        port: parseInt(process.env.DB_PORT || "5432"),
        database: process.env.DB_NAME || "myapp",
        user: process.env.DB_USER || "postgres",
        password: process.env.DB_PASSWORD || "password",
    },
    pool: process.env.NODE_ENV === "production",
} satisfies Config;
```

## Complete Example

```typescript
import { orm, type Config } from "@casekit/orm";
import { sql } from "@casekit/sql";
import { snakeCase } from "es-toolkit";
import pino from "pino";
import * as models from "./models";

const $arrayContains = Symbol("arrayContains");

const config = {
    schema: "app",
    models,
    connection: {
        host: process.env.DB_HOST || "localhost",
        port: parseInt(process.env.DB_PORT || "5432"),
        database: process.env.DB_NAME || "myapp",
        user: process.env.DB_USER || "postgres",
        password: process.env.DB_PASSWORD,
        ssl: process.env.NODE_ENV === "production",
        max: 20,
    },
    pool: true,
    naming: {
        column: snakeCase,
        table: snakeCase,
    },
    extensions: ["uuid-ossp"],
    operators: {
        where: {
            [$arrayContains]: (meta, value) =>
                sql`${meta.column} @> ${value}`,
        },
    },
    logger: pino({
        level: process.env.LOG_LEVEL || "info"
    }),
} as const satisfies Config;

export const db = orm(config);
```
