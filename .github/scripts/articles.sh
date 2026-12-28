#!/usr/bin/env bash
set -euo pipefail

scripts=$(cd "$(dirname "$0")" && pwd)
while IFS= read -r -d '' file; do
  output="${file%.tex}.html"
  if [[ -e "$output" ]]; then
    echo "Cannot generate $output: an HTML article with that name already exists." >&2
    exit 1
  fi
  (
    cd "${file%/*}"
    pandoc --from=latex --to=html5 --standalone --mathml \
      --lua-filter="$scripts/title.lua" --output="./${output##*/}" -- "./${file##*/}"
  )
done < <(find articles -type f -name '*.tex' -print0)
