#!/usr/bin/env bash
# Makes sounds.html, records every sound in a headless browser and prints what was measured. Fails if one clips or is silent, and after
# LIMIT seconds (240), with what it was waiting for.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
export PLAYWRIGHT_MCP_ALLOW_UNRESTRICTED_FILE_ACCESS=1
node measure/page.mjs
name=$(basename "$PWD"); work=$(mktemp -d); page="file://$PWD/sounds.html"; limit=${LIMIT:-240}
p() { (cd "$work" && timeout -k 5 "${wait:-30}" playwright-cli -s="$name-sounds" "$@"); }
trap 'wait=10 p close >/dev/null 2>&1 || true; rm -rf "$work"' EXIT
fail() { echo "$name: $1" >&2; p console error >&2 || true; exit 1; }
wait=60 p open "$page" >/dev/null || fail "the browser did not open the page within a minute"

# Short questions, again and again. One long question that waits in the page once got no answer, though the page had long finished.
at="the page to begin"
until [[ -s $work/numbers ]]; do
  ((SECONDS < limit)) || fail "no end after $limit seconds. It was waiting for: $at"
  answer=$(p eval "() => JSON.stringify({ at: window.SOUNDS_AT, broke: window.SOUNDS_BROKE, list: window.SOUNDS })" | sed -n 2p) || answer=
  [[ -n $answer ]] || { echo "$name: a question got no answer, asking again (it was at: $at)" >&2; sleep 1; continue; }
  now=$(node -e 'const a = JSON.parse(JSON.parse(process.argv[1]));
    if (a.list) require("fs").writeFileSync(process.argv[2], JSON.stringify(a.list));
    console.log(a.broke ? `broke ${a.broke}` : (a.at ?? ""))' "$answer" "$work/numbers")
  [[ $now != broke\ * ]] || fail "a sound could not be made. ${now#broke }"
  at=${now:-$at}
  [[ -s $work/numbers ]] || sleep 0.5
done
node -e 'const list = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
  console.table(list.map(({ says, ...numbers }) => numbers));
  for (const one of list) if (one.says) console.log(`${one.name}. ${one.says}`);
  process.exit(list.some(one => one.clipped || one.peak < 0.001) ? 1 : 0);' "$work/numbers" || fail "a sound clips or is silent"
