import "server-only";

function env(name: string, fallback = "") {
  const v = process.env[name];
  return v == null || v === "" ? fallback : v;
}

export const config = {
  baseUrl: env("MEDGEMMA_BASE_URL", "http://127.0.0.1:8001/v1").replace(/\/+$/, ""),
  model: env("MEDGEMMA_MODEL", "google/medgemma-4b-it"),
  apiKey: env("MEDGEMMA_API_KEY"),
  mock: env("MOCK_MODE", "false").toLowerCase() === "true",
  timeoutMs: Number(env("MEDGEMMA_TIMEOUT_S", "120")) * 1000,
};

export function authHeaders(): Record<string, string> {
  return config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {};
}

let cachedModel: { id: string; at: number } | null = null;

/**
 * Ask the server what it actually serves.
 *
 * The configured id is treated as a preference, not a fact: if the server does
 * not list it, the first id it reports wins. A booth demo that refuses to run
 * because someone re-served the model under a different name is worse than one
 * that adapts and says so in the log.
 */
export async function resolveModel(force = false): Promise<string> {
  if (!force && cachedModel && Date.now() - cachedModel.at < 30_000) {
    return cachedModel.id;
  }
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 5000);
  try {
    const r = await fetch(`${config.baseUrl}/models`, {
      headers: authHeaders(),
      signal: ctl.signal,
      cache: "no-store",
    });
    if (!r.ok) throw new Error(`/models returned HTTP ${r.status}`);
    const body = await r.json();
    const ids: string[] = (body?.data ?? []).map((m: any) => m.id).filter(Boolean);
    if (ids.length === 0) throw new Error("/models listed no models");
    const id = ids.includes(config.model) ? config.model : ids[0];
    if (id !== config.model) {
      console.warn(
        `[medgemma] MEDGEMMA_MODEL=${config.model} is not served; using ${id} instead.`,
      );
    }
    cachedModel = { id, at: Date.now() };
    return id;
  } catch (e: any) {
    if (e?.name === "AbortError") {
      throw new Error(`No answer from ${config.baseUrl} within 5 s.`);
    }
    // Node's fetch collapses every transport failure into "fetch failed"; the
    // useful part is one level down in `cause`. A booth operator needs to see
    // ECONNREFUSED and the address, not a generic string.
    const code = e?.cause?.code ?? e?.code;
    throw new Error(
      `Could not reach the inference server at ${config.baseUrl}` +
        (code ? ` (${code}).` : `: ${e?.message ?? "unknown error"}.`),
    );
  } finally {
    clearTimeout(t);
  }
}
