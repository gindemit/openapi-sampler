# Testing

Run `npm ci`, then `npm run coverage` and `npm run build`.

The coverage command includes lint and runs every Jest suite serially. It collects
every JavaScript module under `src`, including modules no test imports. Reports
are written to `coverage` as terminal output, LCOV, Clover and a JSON summary.
Coverage thresholds fail the command when the global or critical-module floors
are missed. `npm test` runs lint and the same suites without instrumentation.

The regression suite checks generated values against AJV for supported numeric,
string, array and object constraints. Legacy boolean exclusive bounds have
explicit boundary assertions. It also covers value precedence, references,
cycles, composition, filtering, regex generation and deterministic utilities.
Regex tests cover the documented supported subset; this sampler does not promise
general regular-expression or complete JSON Schema satisfiability support.

When adding a bug fix, add a behavior regression first and confirm it fails before
the fix. Prefer schema validation and public `sample` results over snapshots of
internal implementation. Do not lower thresholds to accommodate regressions.
