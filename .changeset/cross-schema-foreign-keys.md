---
"@casekit/orm-migrate": patch
---

Pulled foreign keys now include `schemaTo`, the referenced table's schema. Previously the referenced schema was assumed to be the referencing table's schema, so `generate` misreported any cross-schema foreign key and tried to drop and re-create it on every run.
