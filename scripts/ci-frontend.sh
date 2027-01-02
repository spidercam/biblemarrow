#!/usr/bin/env bash
# Overlap Node install, lint, and Playwright setup with the Blood build.
set -euo pipefail
stamp="${RUNNER_TEMP:?}/ci-frontend"

case "${1:?}" in
  start)
    mkdir -p "$stamp"
    (
      status=0
      npm ci --no-audit --no-fund || status=$?
      if [[ $status -eq 0 ]]; then npm run lint || status=$?; fi
      if [[ $status -eq 0 ]]; then npx playwright install-deps chromium || status=$?; fi
      if [[ $status -eq 0 && "${PLAYWRIGHT_CACHE_HIT:-}" != "true" ]]; then
        npx playwright install --only-shell chromium || status=$?
      fi
      echo "$status" > "$stamp/status.tmp"
      mv "$stamp/status.tmp" "$stamp/status"
    ) </dev/null > "$stamp/log" 2>&1 &
    ;;
  wait)
    until [[ -f "$stamp/status" || $SECONDS -ge 180 ]]; do sleep 0.25; done
    echo "::group::frontend"
    cat "$stamp/log"
    echo "::endgroup::"
    if [[ ! -f "$stamp/status" ]] || [[ "$(<"$stamp/status")" != 0 ]]; then
      echo "::error::frontend setup failed or timed out"
      exit 1
    fi
    ;;
  *) exit 2 ;;
esac
