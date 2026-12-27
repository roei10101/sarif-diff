# Example scans

`service/` holds a small Python module before and after a change. The change
fixes two problems and adds three. `base/` and `head/` are the unedited output
of two scanners for it:

```sh
cd service/before
bandit -q -r . -f sarif -o ../../base/bandit.sarif
pqscan -format sarif . > ../../base/pqscan.sarif
cd ../after
bandit -q -r . -f sarif -o ../../head/bandit.sarif
pqscan -format sarif . > ../../head/pqscan.sarif
```

[Bandit](https://github.com/PyCQA/bandit) 1.9.4 (`pip install 'bandit[sarif]'`)
includes the code of each finding but no fingerprints.
[pqscan](https://github.com/roei10101/pqscan) writes neither, which makes the
pair a good test for the weaker kinds of evidence.

The service is deliberately insecure. Don't use it for anything else.
