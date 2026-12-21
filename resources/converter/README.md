# Bundled v1 → v2 converter

- Source: https://github.com/mmikeww/AHK-v2-script-converter
- Version: commit `41665c5631623c08eb29a1484616a64c69962f2b` (pinned)
- License: Unlicense (public domain), see `LICENSE`
- Only the files needed to convert are copied (no UI, DLLs, tests or bundled exes).
- `convert-cli.ahk` is ours: converts one file with no windows.
- `Converter.ini` holds the converter's default settings. It's shipped so the converter only reads it
  (it would try to create it otherwise, which fails in a read-only install folder).

To update: download a newer commit, copy the same files over, re-test, and change the commit above.
