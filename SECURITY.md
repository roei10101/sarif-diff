# Security policy

## Supported versions

sarif-diff is pre-1.0. Security fixes go into the latest release only.

## Reporting a vulnerability

Please do not open a public issue for security problems. Report them
privately through GitHub:
[Report a vulnerability](https://github.com/roei10101/sarif-diff/security/advisories/new).

Include the version, what you ran and, if you can, a minimal SARIF file that
reproduces the problem. You can expect an acknowledgement within a few days
and a fix or a plan within two weeks for confirmed issues.

## Scope

Scan reports are untrusted input: they quote the scanned code, and anyone who
can open a pull request may control that code. These count as vulnerabilities:

- A report that runs script or adds markup, links or images to the page.
- A page that sends any part of a report somewhere.
- A report that injects terminal control sequences into the text output, or
  markup, links or mentions into the Markdown output.
- A report that crashes or hangs the command, beyond what its size explains.
- A report that makes the gate pass although it contains a new finding at or
  above `--fail-on`.

The last one has a limit. A finding can hide behind another one of the same
rule if both have the same message or code in the same file, because then
nothing in the reports tells them apart. The number of findings still has to
stay the same, so an additional one is always reported.
