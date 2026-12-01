#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
readme="$repo_root/README.md"
output="$repo_root/docs/index.md"

{
  printf '%s\n' '---' 'layout: default' 'title: Documentation' '---' ''
  sed -e 's#docs/assets/#assets/#g' \
      -e 's#](LICENSE)#](https://github.com/mthomason/mbot/blob/master/LICENSE)#g' \
      "$readme"
} > "$output"
