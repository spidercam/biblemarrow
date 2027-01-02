import { hashCode, json, mergeState, sanitizeState, statesEqual, validCode } from "./sync.js";

const MAX_BODY = 32_768;

async function readBody(request) {
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY) throw new Error("too_large");
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_BODY) throw new Error("too_large");
  return text ? JSON.parse(text) : {};
}

async function sync(request, env) {
  if (request.method !== "POST") return json(405, { error: "Use POST to sync reading progress." }, { allow: "POST" });
  const code = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  if (!validCode(code)) return json(400, { error: "Enter a valid sync code." });

  let incoming;
  try {
    incoming = sanitizeState(await readBody(request));
  } catch (error) {
    if (error instanceof Error && error.message === "too_large") {
      return json(413, { error: "Sync request is too large." });
    }
    return json(400, { error: "Could not read that sync request." });
  }

  const key = `plan:${await hashCode(code)}`;
  const stored = sanitizeState(await env.PLAN_SYNC.get(key, { type: "json" }));
  const merged = mergeState(stored, incoming);
  if (!statesEqual(stored, merged)) {
    await env.PLAN_SYNC.put(key, JSON.stringify(merged));
  }
  return json(200, merged);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/plan-sync") {
      try {
        return await sync(request, env);
      } catch {
        return json(500, { error: "Could not sync reading progress." });
      }
    }
    return env.ASSETS.fetch(request);
  },
};
