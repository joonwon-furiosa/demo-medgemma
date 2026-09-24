export type Role = "user" | "assistant";

export type Stats = {
  ttftMs: number | null;
  totalMs: number | null;
  completionTokens: number | null;
  tokensPerSec: number | null;
  promptTokens: number | null;
  cachedTokens: number | null;
};

export type Message = {
  id: string;
  role: Role;
  content: string;
  /** Data URL, only on the first user turn of an image conversation. */
  image?: string;
  stats?: Stats;
  error?: string;
};

export type Health = {
  ok: boolean;
  model: string | null;
  mock: boolean;
  latencyMs: number | null;
  detail?: string;
};
