# TrailPicker testing

This is the maintained test tree, organized by responsibility rather than patch version.

| Directory | Purpose |
| --- | --- |
| `unit/` | Pure domain calculations, validators, transformations |
| `integration/` | Interactions between real application modules; external boundaries are mocked |
| `components/` | React Testing Library DOM tests (`*.dom.test.mjs`) and retained legacy simulations |
| `contracts/` | Transitional source-text UI contracts; retained until useful behavior is covered or deliberately retired |
| `architecture/` | Small permanent structural constraints and test-discovery checks |
| `fixtures/`, `helpers/` | Shared domain fixtures, DOM environment, source loader, discovery |

## Commands

Run from the project root after `npm install` (v189 adds React Testing Library, DOM Testing Library and JSDOM).

- `npm test`: all suites, recursively discovered, including transitional contracts.
- `npm run test:list`: list discovered suites without executing them.
- `npm run test:unit`, `test:integration`, `test:components`, `test:contracts`, `test:architecture`: run one lane.
- `npm run test:behavior`: unit + integration + component tests only; not a release substitute for `npm test`.
- `npm run test:dom`: real React and XML DOM suites; no live browser or network.
- `npm run test:weather`: weather suites.
- `npm run test:db`: opt-in PostgreSQL integration suite. Set `TRAILPICKER_DB_TESTS=1`, `DATABASE_URL` to a disposable database whose name ends in `_test`, and a test-only `AUTH_SECRET`; initialize that database with the current schema and generate the Prisma client first. Never point this suite at development or production data. CI supplies an isolated PostgreSQL service.
- `npm run test:coverage`: Node V8 coverage; custom-transpiled source coverage may not map accurately to original TS. Do not use it as a coverage gate yet.
- `npm run check`: typecheck, lint, all tests, production build (generate Prisma/types first if required by your clean checkout).

## Adding and maintaining tests

Extend an existing domain suite. New files must belong to a maintained lane; no version-numbered filenames. Use meaningful test names describing results. Keep external services mocked for these suites; do not send requests to a production database. Use existing fixtures when relevant; fixture blocks retained during the migration deliberately preserve isolation of older cases. Prefer real imported business functions; use `loadSource` for explicit server/React boundary mocks where required. The loader caches compilation, not module instances. Do not mock the business function being tested. TypeScript compilation belongs in `typecheck` and `build`, not per-patch parsing tests. Avoid exact JSX/source/style assertions in new tests; meaningful architectural invariants are the exception. Update obsolete tests when a feature intentionally changes, rather than permanently skipping failures.

## Known follow-up work

The v188 migration manifest records every original case. v189 begins real DOM migration with calendar and stop selection, inventory, food undo, draft persistence, and GPX parsing. New component tests use real React; mock only external boundaries (server actions, router, storage failures). GPX parsing now has explicit DOM coverage instead of an environment-dependent skip. Some legacy component simulations remain. Remaining source contracts require semantic review; do not delete a contract solely because a DOM test exists nearby. Deduplication and fixture extraction are ongoing. Browser workflows and a coverage gate remain follow-up work. The PostgreSQL lane now covers concurrent persistence, rollback, restore invalidation, history metadata and database request budgets; it is opt-in and must be verified on a real database. The full weather catalog and original XML fixtures must be present.


## v260 maintenance

Version-named regression suites have been renamed by feature. See `V260-TEST-SUITE-REBUILD.md` for installation, retirement decisions and the current test baseline. Remaining failures are not a release sign-off.
