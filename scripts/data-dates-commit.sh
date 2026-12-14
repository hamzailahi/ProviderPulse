#!/usr/bin/env bash
# Record one source's date in v2/data-dates.json on main and push it
# (UX plan 0.7). Usage: data-dates-commit.sh <key> [as_of]
# Works in a fresh worktree of origin/main so the job's own checkout and any
# report commits are untouched, and retries when another job pushes first.
# The commit has no [skip netlify]: the point is that the site redeploys
# with the new date. An unchanged as_of commits nothing.
set -euo pipefail
KEY="$1"; ASOF="${2:-}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WT="$(mktemp -d)/dates"
git -C "$ROOT" config user.name "github-actions[bot]"
git -C "$ROOT" config user.email "41898282+github-actions[bot]@users.noreply.github.com"
for i in 1 2 3 4 5 6; do
  git -C "$ROOT" fetch -q origin main
  rm -rf "$WT"; git -C "$ROOT" worktree prune
  git -C "$ROOT" worktree add -q --detach "$WT" FETCH_HEAD
  r=$(node "$ROOT/scripts/data-dates.mjs" set "$KEY" "$ASOF" --file "$WT/v2/data-dates.json")
  if [ "$r" = unchanged ]; then echo "data dates: $KEY unchanged"; exit 0; fi
  git -C "$WT" add v2/data-dates.json
  git -C "$WT" commit -q -m "Data dates: $KEY ${ASOF:+($ASOF)}"
  if git -C "$WT" push -q origin HEAD:main; then echo "data dates: $KEY recorded"; exit 0; fi
  sleep $((RANDOM % 20 + 5))
done
echo "::error::could not push v2/data-dates.json"; exit 1
