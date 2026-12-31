# Selenium IDE's recorder, as it ships

Three files from Selenium IDE 4.1.0-beta.3, copied byte for byte on 22 Nov 2026, so that the benchmark records and looks up each step as Selenium IDE does (`src/page/baselines/selenium-ide.ts`). Nothing in them is changed. Lint, Prettier and the type check leave them out, and the bundle reaches them by an alias (`src/harness/bundle.ts`), so they can be diffed against the release.

| File | From the npm package `selenium-ide@4.1.0-beta.3` | SHA-256 |
| --- | --- | --- |
| `locator-builders.ts` | `src/browser/windows/PlaybackWindow/preload/locator-builders.ts` | `190cd5d1c6a42a9f8593bbfce46ae5c4d2f2ae4d392046babc9ce1729dcb0b66` |
| `utils.ts` | `src/browser/windows/PlaybackWindow/preload/utils.ts` | `ef89d15581dc06fc63117805a01123c548edaaf84db378fbcba8dbcee9a75ef7` |
| `third-party/find-element.js` | `src/browser/windows/PlaybackWindow/preload/third-party/find-element.js` | `a34a93a5b7f800c582146cfd1d814a704beb8adb43e8f8b2814fe9b0d5376789` |
| `LICENSE` | `LICENSE` | `58d1e17ffe5109a7ae296caafcadfdbe6a7d176f0bc4ab01e12a689b0499d8bd` |

To get them again: `npm pack selenium-ide@4.1.0-beta.3`, then `tar -xzf selenium-ide-4.1.0-beta.3.tgz package/LICENSE package/src/browser/windows/PlaybackWindow/preload`.

`package.json` is the one file added. It says the folder is CommonJS, as Selenium IDE's own package is: it sets no `"type"`, and `find-element.js` assigns `module.exports`. Without it, the benchmark's `"type": "module"` would make the bundle read that file as an ES module.

Selenium IDE is licensed under the Apache License 2.0, in `LICENSE` here. The package ships no NOTICE file. `find-element.js` is generated code from Selenium's atoms, and carries its own MIT notice for the parts from Cybozu Labs and Google.

`locator-builders.ts` imports `@medv/finder`, which the benchmark has as a dev dependency at 4.0.2: the version Selenium IDE's `^4.0.2` installs, since no later 4.x has been published.
