import { expect, it } from "vitest";
import { sameLanguage } from "./locale.ts";

it.each([
  { case: "the locale the guide was captured in", captured: "en-US", current: "en-US", same: true },
  {
    case: "a British user of an app captured in US English",
    captured: "en-US",
    current: "en-GB",
    same: true,
  },
  {
    case: "a German user of an app captured in English",
    captured: "en-US",
    current: "de-DE",
    same: false,
  },
  {
    case: "a bare language tag against a regional one",
    captured: "pt",
    current: "pt-BR",
    same: true,
  },
  {
    case: "an Android-style tag with an underscore",
    captured: "pt_BR",
    current: "pt-PT",
    same: true,
  },
  { case: "tags in different case", captured: "EN-us", current: "en-GB", same: true },
  { case: "a page that declares no language", captured: "en-US", current: undefined, same: true },
  { case: "a guide captured without a locale", captured: undefined, current: "de-DE", same: true },
])("$case", ({ captured, current, same }) => {
  expect(sameLanguage(captured, current)).toBe(same);
});
