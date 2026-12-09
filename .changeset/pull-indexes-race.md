---
"@casekit/orm-migrate": patch
---

Pulling unique constraints no longer fails with "could not open relation with OID …" when an index is dropped elsewhere in the database at the same time. The query now filters by schema before calling `pg_get_indexdef()`, instead of reading the `pg_indexes` view, which calls it for every index in the database.

It also no longer skips a unique index that shares its name with a primary key in another schema.
