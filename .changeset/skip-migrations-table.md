---
"@casekit/orm-migrate": patch
---

`generate` and `pull` no longer treat `public._orm_migrations` as a table to manage. Previously, any config with a model in the `public` schema generated a migration that dropped the migration history table.
