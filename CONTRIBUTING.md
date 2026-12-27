# Contributing

Bug reports are very welcome, above all reports of findings that were matched
to the wrong counterpart or not at all.

## Development setup

You need Node.js 22.12 or newer.

```sh
git clone https://github.com/roei10101/sarif-diff
cd sarif-diff
make install
npx playwright install chromium
make dev     # the page, with hot reload
make check   # everything CI runs: types, linters, unit and browser tests
```

If Chromium is already on your machine, set `CHROMIUM_PATH` to it and skip the
Playwright download.

## Layout

| Directory  | Contents                                                                                  |
| ---------- | ----------------------------------------------------------------------------------------- |
| `src/core` | Parsing, matching and formatting. Uses neither browser nor Node APIs; ESLint enforces it. |
| `src/cli`  | The command: arguments, files and exit status.                                            |
| `src/web`  | The page, in React.                                                                       |
| `e2e`      | Browser tests against the production build.                                               |
| `examples` | Two scans of a small service, used by the tests, the page and the README.                 |

The command has no runtime dependencies, and the page has only React. Please
open an issue before adding one.

## Changing how findings are matched

The order of the passes in `src/core/diff.ts` decides what a gate lets
through. Add a test for a pair that must match and one that looks alike and
must not. When in doubt, prefer reporting a finding as new.

## Commit style

[Conventional Commits](https://www.conventionalcommits.org/): `feat(core): ...`,
`fix(web): ...`, `test(cli): ...`, `docs(readme): ...`, `ci: ...`. Keep each
commit to one logical change, and explain the _why_ in the body when it is not
obvious.
