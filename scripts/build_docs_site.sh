#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
readme="$repo_root/README.md"
output="$repo_root/docs/index.md"

{
  printf '%s\n' '---' 'layout: default' 'title: Overview' 'nav_order: 1' '---' ''
  sed -e 's#docs/assets/#assets/#g' \
      -e 's#](LICENSE)#](https://github.com/mthomason/mbot/blob/HEAD/LICENSE)#g' \
      "$readme"
} > "$output"

# Fail fast if the README gains a relative link or asset the rewrites above do
# not handle; otherwise the docs site would silently ship a 404.
if grep -oE '\]\([^)]*\)' "$output" | grep -vE '\]\((https?:|mailto:|#|/|assets/)'; then
  echo "error: README contains a relative Markdown link the docs site cannot serve" >&2
  exit 1
fi
if grep -oE 'src="[^"]*"' "$output" | grep -vE 'src="(https?:|/|assets/)'; then
  echo "error: README contains a relative asset path the docs site cannot serve" >&2
  exit 1
fi
