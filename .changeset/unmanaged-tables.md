---
"@casekit/orm-schema": patch
"@casekit/orm-config": patch
"@casekit/orm-migrate": patch
---

New `unmanaged` config option: a list of tables (`"table"` or `"schema.table"`) that casekit leaves alone. Migrations never create, alter or drop them or foreign keys that reference them, `db pull` skips them, and `db drop` keeps them.
