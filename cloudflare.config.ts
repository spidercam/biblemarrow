import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./worker/index.js" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "biblemarrow",
    entrypoint,
    compatibilityDate: "2026-12-01",
    workersDev: false,
    domains: ["www.biblemarrow.org"],
    assets: {
      notFoundHandling: "404-page",
      runWorkerFirst: ["/api/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      PLAN_SYNC: bindings.kv(),
    },
    observability: {
      enabled: true,
    },
  },
});
