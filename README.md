# sarif-diff

[![CI](https://github.com/roei10101/sarif-diff/actions/workflows/ci.yml/badge.svg)](https://github.com/roei10101/sarif-diff/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/roei10101/sarif-diff)](https://github.com/roei10101/sarif-diff/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Shows what changed between two security scans: which findings are new, which
are fixed and which were there all along. It reads
[SARIF](https://docs.oasis-open.org/sarif/sarif/v2.1.0/sarif-v2.1.0.html), the
format that CodeQL, Semgrep, Bandit, gosec and most other scanners can write,
and comes as a page for people and as a command for CI.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/results-dark.webp">
  <img alt="The page after comparing two scans: 3 new, 2 fixed and 5 unchanged findings, with the details of an SQL injection next to the list" src="docs/results-light.webp">
</picture>

## Why

The first scan of an existing project finds hundreds of problems. Failing the
build on all of them isn't an option, so the scan ends up as a report that
nobody opens. The useful question for a pull request is a smaller one: what
does _this change_ add?

Comparing the two files line by line doesn't answer it, because every line
added above a finding moves it. sarif-diff follows findings when code moves,
and tells you for each one how it was recognised.

## Quick start

You need Node.js 22.12 or newer.

```sh
git clone https://github.com/roei10101/sarif-diff
cd sarif-diff
npm ci
```

**The page.** `npm run dev` prints its address. Drop in two scans, or choose
the example. If the scans ran in two checkouts and have absolute paths, it
offers to compare them relative to those directories. `npm run build:web`
writes a static copy to `dist/web` that any web server can host.

**The command.** Compare the example scans:

```console
$ node dist/cli/cli/bin.js examples/base examples/head
New
  + medium   exports.py:26  Bandit/B608
      Possible SQL injection vector through string-based query construction.
  + medium   exports.py:37  Bandit/B306
      Use of insecure and deprecated function (mktemp).
  + medium   keys.py:11  pqscan/PQC009
      EC: elliptic-curve key generation. Replace with ML-KEM-768 (FIPS 203) if the key is used for key agreement, or ML-DSA-65 (FIPS 204) if it signs.

Fixed
  - high     exports.py:20  Bandit/B501
      Call to requests with verify=False disabling SSL certificate checks, security issue.
  - medium   exports.py:12  Bandit/B506
      Use of unsafe yaml load. Allows instantiation of arbitrary objects. Consider yaml.safe_load().

3 new, 2 fixed, 5 unchanged
```

Without a clone, `npx github:roei10101/sarif-diff` downloads, builds and runs
it.

## Usage

```text
sarif-diff [options] <base> <head>
```

`<base>` is the older scan. Each side is a SARIF 2.1.0 file, or a directory
whose `*.sarif` files are read together.

| Option                  | Effect                                                                                              |
| ----------------------- | --------------------------------------------------------------------------------------------------- |
| `--fail-on <severity>`  | Exit with 1 if a new finding is at least this severe: `critical`, `high`, `medium`, `low` or `info` |
| `--format <format>`     | `text` (default), `markdown`, `json` or [`sarif`](#sarif-output)                                    |
| `--output <file>`       | Write the report to a file                                                                          |
| `--root <dir>`          | Make absolute paths below this directory relative. Can be repeated                                  |
| `--renames <file>`      | Follow findings into [renamed files](#renamed-files)                                                |
| `--max-drift <lines>`   | How far a finding may move when only its message identifies it (default 100)                        |
| `--allow-missing-tools` | Accept a head scan that lacks a tool of the base scan                                               |

| Exit status | Meaning                                                       |
| ----------- | ------------------------------------------------------------- |
| 0           | No new finding reaches `--fail-on`, or `--fail-on` is not set |
| 1           | A new finding reaches `--fail-on`                             |
| 2           | Wrong usage, unreadable input, or an incomplete head scan     |

### In a pull request

Scan the target branch and the pull request with the same tool, then compare.
This job fails if the pull request adds a problem of medium severity or worse,
and shows the comparison in the job summary:

```yaml
on: pull_request

permissions:
  contents: read

jobs:
  new-findings:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
      - run: pip install 'bandit[sarif]'
      - name: Scan both versions
        run: |
          bandit -r src -f sarif -o "$RUNNER_TEMP/head.sarif" --exit-zero
          git diff --name-status -M "origin/$GITHUB_BASE_REF" HEAD > "$RUNNER_TEMP/renames.txt"
          git checkout --quiet "origin/$GITHUB_BASE_REF"
          bandit -r src -f sarif -o "$RUNNER_TEMP/base.sarif" --exit-zero
      # Newer than v0.1.0, which has no action yet.
      - uses: roei10101/sarif-diff@9e3087e4255f432eb7425c7c4a2c5e9599bcc170
        with:
          base: ${{ runner.temp }}/base.sarif
          head: ${{ runner.temp }}/head.sarif
          renames: ${{ runner.temp }}/renames.txt
          fail-on: medium
```

| Input                 | Effect                                                             |
| --------------------- | ------------------------------------------------------------------ |
| `base`, `head`        | The older and the newer scan: a SARIF file, or a directory of them |
| `fail-on`             | Like `--fail-on`. Without it, new findings don't fail the step     |
| `root`                | Like `--root`, one directory per line                              |
| `renames`             | Like `--renames`, see [renamed files](#renamed-files)              |
| `allow-missing-tools` | `true` accepts a head scan that lacks a tool of the base scan      |

The outputs `new`, `fixed` and `unchanged` are the numbers of findings, and
`report` is the path of the comparison as JSON. They are set even if the step
fails, for a later step with `if: always()`.

The action uses the Node.js that is on the runner, 22.12 or newer. If your job
switches to an older one, run this step before that.

Both scans run in the same directory here. If they don't, and the tool writes
absolute paths, as Ruff and ESLint do, pass both directories with `root`. The
log names them if you forget.

### Renamed files

Without fingerprints, a finding is tied to its file, and a renamed file turns
all of its findings into fixed and new ones. Git knows the new names:

```sh
git diff --name-status -M main HEAD > renames.txt
sarif-diff --renames renames.txt base.sarif head.sarif
```

The page asks for the same list when a comparison looks as if files had been
renamed.

The names in that list start at the root of the repository, so run the scanner
there as well, or make its paths relative to it with `--root`.

### SARIF output

SARIF has its own field for the outcome of a comparison, `baselineState`.
`--format sarif` writes the head scan back with that field set, for viewers and
scripts that understand it:

```sh
sarif-diff --format sarif --output compared.sarif base.sarif head.sarif
jq '.runs[].results[] | select(.baselineState == "new") | .ruleId' compared.sarif
```

| `baselineState` | Meaning                                                                      |
| --------------- | ---------------------------------------------------------------------------- |
| `new`           | Not in the base scan, or its suppression was lifted                          |
| `unchanged`     | In both scans, even if it moved                                              |
| `updated`       | In both scans, and suppressed since                                          |
| not set         | Not compared: a passed check, or a result that was not active in either scan |

Everything else stays as the scanner wrote it, including the paths, whatever
`--root` says. The files of a directory become one log with all their runs.
Fixed findings are not in the output. SARIF would call them `absent`, but a
viewer that ignores the field would show them as open problems.

## How it works

```mermaid
flowchart LR
  A[base.sarif] --> P[parse]
  B[head.sarif] --> P
  P --> M[match]
  M --> W[page]
  M --> C[command]
```

Parsing, matching and formatting live in `src/core`, which uses neither
browser nor Node APIs. The page and the command are thin layers on top, so
they can't disagree about a result.

### Matching

Only findings of the same tool and rule are compared. Pairs are made in
passes, from the strongest evidence to the weakest, and each finding is used
once:

1. **Fingerprint.** Both have an equal value in `fingerprints` or
   `partialFingerprints`. The same file is preferred over another one.
2. **Location.** Same file, line and message.
3. **Code.** Same file and code snippet, ignoring whitespace.
4. **Message.** Same file and message, at most `--max-drift` lines apart.
5. **Moved file.** Same code and message in a file of the same name.

With `--renames`, a file counts as the same one under its old and its new name.

Within a pass, the closest lines are paired first. If a tool fingerprints a
rule in both scans, passes 2 to 5 are skipped for those findings: the tool
knows better than a guess from the outside.

### Severity

A rule's `security-severity` score decides, in the bands of CVSS: from 9.0
critical, from 7.0 high, from 4.0 medium, below that low. Without a score, the
SARIF level does: `error` is high, `warning` medium, `note` low and `none`
info.

## Design decisions

- **A missing tool is an error, not a success.** If the scanner crashed or its
  file wasn't uploaded, all of its old findings are gone, and a naive
  comparison reports a perfect pull request. sarif-diff doesn't call those
  findings fixed, and exits with 2.
- **In doubt, a finding is new.** A false alarm costs a minute. A new problem
  that is taken for an old one is never seen.
- **Suppressed is not fixed.** A finding that somebody suppressed gets its own
  category, and one whose suppression was lifted counts as new.
- **The page can't leak a report.** Its Content Security Policy starts from
  `default-src 'none'` and allows no connections, so the browser enforces what
  the page promises. A browser test checks it against the production build.
- **Reports are untrusted.** They quote code that a stranger may have written.
  The page renders them as plain text and only links to `http(s)` addresses,
  the text output drops terminal control characters, and the Markdown output
  escapes markup, links and mentions.

## Limitations

- Two findings of one rule with the same message in the same file can't be told
  apart unless the tool writes fingerprints or code snippets. If one is fixed
  while another appears nearby, that shows up as unchanged. The total still
  has to add up, so an additional finding is always reported.
- A finding without a fingerprint in a renamed file shows up as fixed and new,
  unless the comparison gets the [renames](#renamed-files).
- Results in external property files (`externalPropertyFileReferences`) are not
  read.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Please report security problems
[privately](SECURITY.md).

## License

[MIT](LICENSE). The bundled fonts, Inter and JetBrains Mono, are under the
[SIL Open Font License](https://openfontlicense.org).
