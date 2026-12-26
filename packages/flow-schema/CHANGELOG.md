# @odux/flow-schema

## 0.4.0

### Minor Changes

- A step can now say how the guide moves on from it. A tooltip or a beacon step has a new optional field, `advance`:
  
  - `"button"`: the step shows a button, and the guide moves on when the user presses it. A step without the field is read this way, so every flow written before this release means what it did.
  - `"target_click"`: the guide moves on when the user clicks the step's own element, and the step shows no button.
  
  A modal step has no element and no `advance`: it always has the button.
  
  `Advance` is a new export, the schema and its type, and `advanceConditions` in `@odux/flow-schema/values` lists the two values. `schemaVersion` stays 1.

## 0.3.0

No changes in this release.

## 0.2.0

No changes in this release.

## 0.1.0

First release.

- **`Flow`, `Step` and `Fingerprint`**, as Zod schemas with a TypeScript type of the same name each. A step is a tooltip, a modal or a beacon. `schemaVersion` is 1.
- **`@odux/flow-schema/values`** holds every enum value and literal a flow can contain, as plain constants, and imports nothing.
- Three fields are deprecated from the start: `Signals.excludedRoutes`, `Signals.routeSample` and `Fingerprint.alikeTwins`. Capture writes none of them and the engine reads none. They are in the schema so that fingerprints captured before this release still parse.
