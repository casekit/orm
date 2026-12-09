---
"@casekit/orm-migrate": patch
---

`generate` no longer drops extensions that aren't listed in the config's `extensions`. Previously, an extension created another way (by a database init script, for example) was dropped by the next generated migration. Like tables without models, unlisted extensions are now left alone, including one removed from the config; drop it by hand if you mean to.
