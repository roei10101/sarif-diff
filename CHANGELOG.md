# Changelog

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- `--format sarif` writes the head scan with the outcome of the comparison in
  the `baselineState` of each result (#2).
- GitHub Action that compares two scans, writes the job summary and fails on
  new findings (#4).
- The page notices that two scans with absolute paths ran in different
  directories, and offers to compare relative paths (#3).
- `--renames` reads the output of `git diff --name-status` and follows findings
  into renamed files (#5). The page offers to read the same list when a
  comparison looks as if files had been renamed.
- The command names the directories to pass with `--root` when two scans with
  absolute paths ran in different ones.

## [0.1.0] - 2026-12-27

### Added

- Comparison of two SARIF 2.1.0 scans into new, fixed, unchanged and suppressed
  findings, by fingerprint, position, code and message.
- Command with text, Markdown and JSON output, a `--fail-on` gate for new
  findings, and a separate exit status for incomplete scans.
- Page that compares the files in the browser, with search, filters, grouping
  and a dark mode.

[Unreleased]: https://github.com/roei10101/sarif-diff/compare/v0.1.0...main
[0.1.0]: https://github.com/roei10101/sarif-diff/releases/tag/v0.1.0
