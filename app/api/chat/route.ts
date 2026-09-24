import { config, authHeaders, resolveModel } from "@/lib/server-config";
import { systemPrompt, type PresetId } from "@/lib/presets";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

type InMsg = { role: "user" | "assistant"; content: string; image?: string };

const MOCK_TEXT = `## Findings

The frontal projection is adequately inspired and rotated within acceptable limits. **Lung volumes** are normal. The **cardiomediastinal silhouette** is within normal limits for the projection. No focal consolidation, pleural effusion, or pneumothorax is identified. The **costophrenic angles** are sharp. Osseous structures show no acute abnormality.

## Impression

1. No acute cardiopulmonary abnormality.
2. Correlate clinically; comparison with prior studies would increase confidence.

*Mock stream — MOCK_MODE is on, so no RNGD server was contacted.*`;

function sse(obj: unknown) {
  return `data: ${JSON.stringify(obj)}\n\n`;
}

/** Scripted stream so the UI can be rehearsed with no accelerator present. */
function mockStream(): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  const words = MOCK_TEXT.split(/(\s+)/);
  let i = 0;
  const started = Date.now();
  return new ReadableStream({
    async pull(ctrl) {
      if (i === 0) await new Promise((r) => setTimeout(r, 240)); // a plausible TTFT
      if (i >= words.length) {
        ctrl.enqueue(
          enc.encode(
            sse({
              type: "done",
              usage: {
                completion_tokens: Math.round(words.length / 2),
                prompt_tokens: 281,
                cached_tokens: 0,
              },
              totalMs: Date.now() - started,
            }),
          ),
        );
        ctrl.enqueue(enc.encode("data: [DONE]\n\n"));
        ctrl.close();
        return;
      }
      ctrl.enqueue(enc.encode(sse({ type: "delta", text: words[i++] })));
      await new Promise((r) => setTimeout(r, 18));
    },
  });
}

export async function POST(req: Request) {
  let body: {
    messages: InMsg[];
    preset?: PresetId;
    lang?: "en" | "ko";
    maxTokens?: number;
  };
  try {
    body = await req.json();
  } catch {
    return new Response(sse({ type: "error", message: "Malformed request body." }), {
      status: 400,
      headers: { "Content-Type": "text/event-stream" },
    });
  }

  const sseHeaders = {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  };

  if (config.mock) {
    return new Response(mockStream(), { headers: sseHeaders });
  }

  // Build the upstream payload. Images ride as data URLs inside the content
  // array; they are never written to disk and never logged.
  const upstreamMessages: any[] = [
    { role: "system", content: systemPrompt(body.preset ?? "general", body.lang ?? "en") },
    ...body.messages.map((m) =>
      m.image
        ? {
            role: m.role,
            content: [
              { type: "text", text: m.content },
              { type: "image_url", image_url: { url: m.image } },
            ],
          }
        : { role: m.role, content: m.content },
    ),
  ];

  let model: string;
  try {
    model = await resolveModel();
  } catch (e: any) {
    return new Response(
      sse({ type: "error", message: e?.message ?? "The inference server is unreachable." }) +
        "data: [DONE]\n\n",
      { headers: sseHeaders },
    );
  }

  const ctl = new AbortController();
  const timeout = setTimeout(() => ctl.abort(), config.timeoutMs);
  // If the visitor navigates away or hits stop, drop the upstream request too —
  // otherwise the card keeps generating for a browser that is gone.
  req.signal.addEventListener("abort", () => ctl.abort());

  const started = Date.now();
  let upstream: Response;
  try {
    upstream = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({
        model,
        messages: upstreamMessages,
        stream: true,
        stream_options: { include_usage: true },
        max_tokens: Math.min(Math.max(body.maxTokens ?? 768, 32), 4096),
        // Greedy: a booth should give the same answer to the same question, and
        // the RNGD-vs-GPU comparison was run this way too.
        temperature: 0,
      }),
      signal: ctl.signal,
    });
  } catch (e: any) {
    clearTimeout(timeout);
    const message =
      e?.name === "AbortError"
        ? `The server did not respond within ${config.timeoutMs / 1000} s.`
        : `Could not reach the inference server at ${config.baseUrl} (${e?.cause?.code ?? e?.message ?? "network error"}).`;
    return new Response(sse({ type: "error", message }) + "data: [DONE]\n\n", {
      headers: sseHeaders,
    });
  }

  if (!upstream.ok || !upstream.body) {
    clearTimeout(timeout);
    // Read the error body — but cap it, so a stack trace cannot flood the UI.
    const detail = (await upstream.text().catch(() => "")).slice(0, 400);
    return new Response(
      sse({
        type: "error",
        message: `Inference server returned HTTP ${upstream.status}. ${detail}`.trim(),
      }) + "data: [DONE]\n\n",
      { headers: sseHeaders },
    );
  }

  const enc = new TextEncoder();
  const dec = new TextDecoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      const reader = upstream.body!.getReader();
      let buf = "";
      let usage: any = null;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          // SSE frames are separated by a blank line; anything short of that is
          // a partial frame and has to wait for the next chunk.
          const frames = buf.split("\n\n");
          buf = frames.pop() ?? "";
          for (const frame of frames) {
            const line = frame.split("\n").find((l) => l.startsWith("data:"));
            if (!line) continue;
            const payload = line.slice(5).trim();
            if (payload === "[DONE]") continue;
            let chunk: any;
            try {
              chunk = JSON.parse(payload);
            } catch {
              continue;
            }
            if (chunk.usage) usage = chunk.usage;
            const delta = chunk.choices?.[0]?.delta?.content;
            if (delta) ctrl.enqueue(enc.encode(sse({ type: "delta", text: delta })));
          }
        }
        ctrl.enqueue(
          enc.encode(
            sse({
              type: "done",
              totalMs: Date.now() - started,
              usage: {
                completion_tokens: usage?.completion_tokens ?? null,
                prompt_tokens: usage?.prompt_tokens ?? null,
                cached_tokens: usage?.prompt_tokens_details?.cached_tokens ?? null,
              },
            }),
          ),
        );
      } catch (e: any) {
        if (e?.name !== "AbortError") {
          ctrl.enqueue(
            enc.encode(
              sse({ type: "error", message: `Stream interrupted: ${e?.message ?? e}` }),
            ),
          );
        }
      } finally {
        clearTimeout(timeout);
        ctrl.enqueue(enc.encode("data: [DONE]\n\n"));
        ctrl.close();
        reader.releaseLock();
      }
    },
    cancel() {
      ctl.abort();
    },
  });

  return new Response(stream, { headers: sseHeaders });
}
