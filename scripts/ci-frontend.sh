#!/usr/bin/env bash
set -euo pipefail
if [[ "${FRONTEND_CACHE_HIT:-}" != "true" ]]; then
  npm ci --no-audit --no-fund
  node_modules/.bin/playwright install --only-shell chromium
fi
npm run lint
# Hosted runners usually have the shared libraries already. Only use apt
# when Chromium cannot launch. The browser suites still run on every push.
if ! node --input-type=module -e 'import { chromium } from "playwright"; await (await chromium.launch()).close()'; then
  node_modules/.bin/playwright install-deps chromium
fi
