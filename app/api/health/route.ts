import { NextResponse } from "next/server";
import { config, resolveModel } from "@/lib/server-config";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Cheap enough to poll every 30 s: one GET to /v1/models, timed.
 * The badge in the header is the first thing a visitor looks at, so this has to
 * answer fast and never throw.
 */
export async function GET() {
  if (config.mock) {
    return NextResponse.json({
      ok: true,
      model: config.model,
      mock: true,
      latencyMs: 0,
      detail: "MOCK_MODE — no RNGD server is being contacted.",
    });
  }

  const started = Date.now();
  try {
    const model = await resolveModel();
    return NextResponse.json({
      ok: true,
      model,
      mock: false,
      latencyMs: Date.now() - started,
    });
  } catch (e: any) {
    return NextResponse.json(
      {
        ok: false,
        model: null,
        mock: false,
        latencyMs: Date.now() - started,
        detail: e?.message ?? "The inference server did not answer.",
      },
      { status: 503 },
    );
  }
}
