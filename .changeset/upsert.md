---
"@casekit/orm": patch
---

`createOne` and `createMany` support upserts with `onConflict: { do: "update", target, set, where? }`. `set` takes a list of fields to copy from the row being inserted, an object of values and SQL expressions, or a function of `{ existing, excluded }` column references. `onConflict: { do: "nothing" }` also accepts an optional `target`.
