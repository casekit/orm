---
"@casekit/orm-migrate": patch
"@casekit/orm-cli": patch
---

Migrations and `db drop` now only touch tables that have a model. `generate` no longer emits `DROP TABLE` for tables without a model (another tool's tables, or a table whose model was deleted; drop those by hand), and leaves foreign keys that point at such tables alone. `db drop` drops the models' tables and the migration history instead of their whole schemas, so a following `db migrate` recreates everything.
