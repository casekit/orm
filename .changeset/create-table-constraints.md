---
"@casekit/orm-migrate": patch
---

`generate` now adds a new table's unique constraints and foreign keys in the same migration that creates it. Previously the `CREATE TABLE` had only its columns and primary key, and the constraints only appeared in the next migration. Foreign keys are added after every new table exists, so they can reference tables declared later in the config.

Constraints added to a table created in the same migration no longer raise "cautious" safety warnings, since the table is empty.
