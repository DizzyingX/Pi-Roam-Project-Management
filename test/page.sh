#!/bin/sh
set -eu
# Keep the test host's SDK outside the plugin root, as in a real Pi install.
# Otherwise the 1.12 loader classifies built-in contracts as nested dependencies.
root=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
outer=$(mktemp -d "${TMPDIR:-/tmp}/pi-roam-projects-page-XXXXXX")
trap 'rm -rf "$outer"' EXIT
ln -s "$root/node_modules" "$outer/node_modules"
work=$(mktemp -d "$outer/page-test-XXXXXX")
cp -r "$root/src" "$work/"
cp "$root/package.json" "$root/plugin.json" "$root/plugin.ts" "$root/contract.ts" "$root/server.ts" "$root/web.tsx" "$work/"
cp -r test "$work/"
sample_file="$root/test/fixtures/sample-requirements.md"
mkdir "$work/sample"; cp "$sample_file" "$work/sample/Requirements.md"
cd "$work"
mkdir editable; cp sample/Requirements.md editable/
git -C editable init -q
git -C editable config user.name Tester
git -C editable config user.email tester@example.com
git -C editable config commit.gpgsign false
git -C editable config core.hooksPath .git/hooks
git -C editable add Requirements.md
git -C editable commit -qm 初版
git -C editable tag REV-001
PI_ROAM_CASE_MS=20000 node --disable-warning=ExperimentalWarning --import @earendil-works/pi-roam/v1/testing/register --test --test-timeout=60000 --test-force-exit "test/*.test.tsx"
