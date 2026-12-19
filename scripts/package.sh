#!/usr/bin/env bash
# Builds the installable extension package: dist/browserstm-<version>.zip
# The zip contains only the files Chrome needs (no tests, docs or tooling).
set -euo pipefail

cd "$(dirname "$0")/.."

VERSION=$(node -p "require('./manifest.json').version")
NAME="browserstm-${VERSION}"
OUT="dist/${NAME}.zip"

FILES=(manifest.json src popup icons)

# Sanity checks: manifest parses, and every file it references exists.
node -e '
  const fs = require("fs");
  const m = JSON.parse(fs.readFileSync("manifest.json", "utf8"));
  const refs = [
    m.background.service_worker,
    m.action.default_popup,
    ...Object.values(m.icons),
    ...Object.values(m.action.default_icon),
  ];
  const missing = refs.filter((f) => !fs.existsSync(f));
  if (missing.length) { console.error("manifest references missing files:", missing); process.exit(1); }
'

rm -rf dist
mkdir -p dist
zip -r -q -X "$OUT" "${FILES[@]}" -x '*.DS_Store'

echo "Built $OUT"
# Expose the path to GitHub Actions, if running there.
if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
  {
    echo "zip=$OUT"
    echo "name=$NAME"
    echo "version=$VERSION"
  } >> "$GITHUB_OUTPUT"
fi
