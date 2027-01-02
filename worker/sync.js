const KEY = /^tabletalk-2027\|\d{4}-\d{2}-\d{2}\|(ot|nt)$/;
const CODE = /^[A-Z0-9]{16,32}$/;

export function normalizeCode(value) {
  return String(value || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

export function validCode(value) {
  return CODE.test(normalizeCode(value));
}

export function emptyState() {
  return { plan: {}, times: {} };
}

export function sanitizeState(input) {
  const state = emptyState();
  if (!input || typeof input !== "object") return state;
  const plan = input.plan && typeof input.plan === "object" ? input.plan : {};
  const times = input.times && typeof input.times === "object" ? input.times : {};
  for (const [key, value] of Object.entries(plan)) {
    if (!KEY.test(key) || typeof value !== "boolean") continue;
    const time = Number(times[key]);
    state.plan[key] = value;
    state.times[key] = Number.isFinite(time) && time > 0 ? time : 1;
  }
  return state;
}

export function mergeState(left, right) {
  const a = sanitizeState(left);
  const b = sanitizeState(right);
  const merged = emptyState();
  for (const key of new Set([...Object.keys(a.plan), ...Object.keys(b.plan)])) {
    const leftTime = a.times[key] || 0;
    const rightTime = b.times[key] || 0;
    if (rightTime > leftTime) {
      merged.plan[key] = b.plan[key];
      merged.times[key] = rightTime;
    } else if (leftTime > 0) {
      merged.plan[key] = a.plan[key];
      merged.times[key] = leftTime;
    }
  }
  return merged;
}

export function statesEqual(left, right) {
  const leftKeys = Object.keys(left.plan);
  const rightKeys = Object.keys(right.plan);
  if (leftKeys.length !== rightKeys.length) return false;
  for (const key of leftKeys) {
    if (left.plan[key] !== right.plan[key] || left.times[key] !== right.times[key]) return false;
  }
  return true;
}

export async function hashCode(code) {
  const bytes = new TextEncoder().encode(normalizeCode(code));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function json(status, body, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "strict-transport-security": "max-age=31536000; includeSubDomains",
      ...extraHeaders,
    },
  });
}
