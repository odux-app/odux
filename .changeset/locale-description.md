---
"@odux/flow-schema": patch
"@odux/engine-core": patch
"@odux/engine-web": patch
---

The description of `Fingerprint.locale`, in the types and in `flow.schema.json`, said text signals are skipped on a page in another language. That happens only where you pass the page's `locale` to `resolve` or `anchor`. Left out, text is compared in every language, which is what the descriptions of `locale` and `anchor` now recommend: skipping it also drops the text a translation leaves alone, such as a record's data. Nothing else changes.
