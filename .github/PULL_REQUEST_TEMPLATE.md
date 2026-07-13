## What & why

<!-- What does this PR change, and why? Link an issue if one exists. -->

## How was this verified?

<!-- e.g. "Added/updated unit tests in src/engine/foo.test.ts"; "Ran npm test / npm run lint / npm run build locally"; "Manually tested via F5 against <workspace>". -->

## Checklist

- [ ] `npm run build` passes (strict `tsc -b`)
- [ ] `npx tsc --noEmit -p webview-ui/tsconfig.json` passes (if `webview-ui/` was touched)
- [ ] `npm run lint` passes
- [ ] `npm test` passes, and new/changed engine logic has a colocated `*.test.ts`
- [ ] `npm run bundle` succeeds
- [ ] `CHANGELOG.md` updated for user-visible changes
