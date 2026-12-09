---
"@casekit/orm-migrate": patch
---

`generate` no longer reports a column as changed when the model and the database spell its type differently. For example, a `timestamptz` field compared against a pulled `timestamp with time zone` used to emit `ALTER COLUMN … TYPE timestamptz` on every run, flagged as unsafe. Types are now compared in a canonical form (aliases such as `timestamptz`, `int4`, `bool`, `varchar` and `decimal`, in any case and spacing, including array element types). The generated SQL still uses the type as the model writes it.
