#!/usr/bin/env bash
# Only Node's standard library is needed here. Chromium and npm dependencies
# can be restored in parallel with the entire static build.
set -euo pipefail
site="${RUNNER_TEMP:?}/bin/site"
if [[ "${GENERATOR_CACHE_HIT:-}" != "true" ]]; then
  mkdir -p "$RUNNER_TEMP/bin"
  blood build --release --opt 3 --lto thin biblemarrow.ci.main -o "$site"
fi

"$site" --check-content
SECONDS=0
python3 -m pip install --quiet --disable-pip-version-check pillow &
pid_pillow=$!
"$site" --build
wait "$pid_pillow"
node scripts/build-daily.mjs &
pid_daily=$!
python3 scripts/og-images.py
wait "$pid_daily"
echo "$SECONDS" > "$RUNNER_TEMP/pages-checks/build.seconds"
