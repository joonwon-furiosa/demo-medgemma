import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Card telemetry, from whichever side of the tunnel can actually see the card.
 *
 * RNGD_TELEMETRY_URL points at scripts/rngd_telemetry.py running on the RNGD
 * host (through an SSH tunnel when the browser and the app are on a laptop).
 * Set it to "local" when the app itself runs on that host and can just call
 * furiosa-smi.
 */
const SOURCE = process.env.RNGD_TELEMETRY_URL ?? "http://127.0.0.1:8002/telemetry";

async function fromLocalSmi() {
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const run = promisify(execFile);
  const [info, status] = await Promise.all([
    run("furiosa-smi", ["info"], { timeout: 8000 }),
    run("furiosa-smi", ["status"], { timeout: 8000 }).catch(() => ({ stdout: "" })),
  ]);
  const devices: any[] = [];
  for (const line of info.stdout.split("\n")) {
    if (!line.includes("|") || !line.includes("rngd")) continue;
    const c = line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((s) => s.trim());
    if (c.length < 5) continue;
    devices.push({
      device: c[1],
      firmware: c[2],
      temp_c: parseFloat(c[3]) || null,
      power_w: parseFloat(c[4]) || null,
      core_util: [] as number[],
    });
  }
  let cur: any = null;
  for (const line of (status as any).stdout.split("\n")) {
    const name = line.match(/\bnpu\d+\b/)?.[0];
    if (name) cur = devices.find((d) => d.device === name) ?? cur;
    const mem = line.match(/([\d.]+)\s*\/\s*([\d.]+)\s*GiB/);
    if (mem && cur) {
      cur.mem_used_gib = parseFloat(mem[1]);
      cur.mem_total_gib = parseFloat(mem[2]);
    }
    // "Core 3: -" is an idle core, not a missing one.
    const core = line.match(/Core\s+(\d+):\s*([\d.]+)%|Core\s+(\d+):\s*-/);
    if (core && cur) cur.core_util[Number(core[1] ?? core[3])] = parseFloat(core[2] ?? "0");
  }
  return { ts: Date.now() / 1000, age_s: 0, devices, error: null };
}

export async function GET() {
  try {
    if (SOURCE === "local") return NextResponse.json(await fromLocalSmi());
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 4000);
    try {
      const r = await fetch(SOURCE, { signal: ctl.signal, cache: "no-store" });
      if (!r.ok) throw new Error(`telemetry source returned HTTP ${r.status}`);
      return NextResponse.json(await r.json());
    } finally {
      clearTimeout(t);
    }
  } catch (e: any) {
    // A missing telemetry feed must never take the demo down — the panel just
    // shows itself as unavailable.
    return NextResponse.json(
      { ts: 0, age_s: null, devices: [], error: e?.cause?.code ?? e?.message ?? "unavailable" },
      { status: 200 },
    );
  }
}
