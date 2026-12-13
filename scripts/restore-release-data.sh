#!/usr/bin/env bash
set -euo pipefail

# The branch contains validated release inputs, never executable site code.
ref=refs/heads/site-data
remote=$(git ls-remote --heads origin "$ref")
revision=none
if [[ -n "$remote" ]]; then
  git fetch --no-tags --depth=1 origin "$ref"
  revision=$(git rev-parse FETCH_HEAD)
  files=(public/data/{listings,courses,tool-metadata}.json)
  # Generations saved before the publications archive use the seed from main.
  if [[ -n "$(git ls-tree "$revision" -- public/data/publications.json)" ]]; then
    files+=(public/data/publications.json)
  else
    test -f public/data/publications.json || { echo 'Missing publications seed' >&2; exit 1; }
  fi
  for file in "${files[@]}"; do
    mode=$(git ls-tree --format='%(objectmode)' "$revision" -- "$file")
    [[ "$mode" == 100644 ]] || { echo "Missing or invalid release snapshot: $file" >&2; exit 1; }
  done
  git restore --source="$revision" --worktree -- "${files[@]}"
  echo "Using validated snapshots from $revision."
else
  echo 'No site-data branch yet; using the committed seed.'
fi
printf 'revision=%s\n' "$revision" >> "$GITHUB_OUTPUT"
