#!/usr/bin/env bash
# Runs when Claude is about to finish. If the page or its test has uncommitted changes, run the test and hand a
# failure back once (exit 2). Vercel runs the same test before every deploy.
grep -Eq '"stop_hook_active": *true' && exit 0 # already sent back once: don't loop
cd "$CLAUDE_PROJECT_DIR" || exit 0
[ -n "$(git status --porcelain -- index.html test-seeds.cjs)" ] || exit 0
command -v node >/dev/null || exit 0
out=$(node test-seeds.cjs 2>&1) && exit 0
echo "test-seeds.cjs failed on the uncommitted changes:" >&2
echo "$out" | tail -30 >&2
exit 2
