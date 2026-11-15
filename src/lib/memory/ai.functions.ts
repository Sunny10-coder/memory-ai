import { isGenericTitle, parsePage } from "./logic.ts";

type Provider = "grok" | "gemini" | "nvidia";

export type AiResult = {
  ok: boolean;
  text: string;
  error: string;
  transient: boolean;
  provider: string;
  usage: { prompt: number; completion: number } | null;
};

type AiInput = {
  task: "analyse" | "chat" | "ping";
  provider: Provider;
  text: string;
  kind: string;
  language: string;
  geminiKey: string;
  nvidiaKey: string;
  geminiModel: string;
  nvidiaModel: string;
  imageBase64: string;
  imageMime: string;
  question: string;
  memories: { id: string; title: string; summary: string; body: string; when: string }[];
};

const ANALYSE = `You organise one personal memory for a private notes app. Use only the provided content. Never invent facts, names, dates, phone numbers, or places. If image text is visible, copy it into ocr exactly. Reply with JSON only:
{"title":"","summary":"","tags":[],"language":"en","collection":"Personal","ocr":""}
title is at most 8 words and names the actual subject, never the app it was shared from. summary is one or two sentences: what this is, then the practical use cases. tags has 3 to 6 short keywords and should include fitting labels such as productivity, app development, tool, promo, or movie. collection is exactly one of: Personal, Work, Travel, Family, Documents, Shopping, Ideas, Learning, Entertainment, GitHub, Promo, Movie watchlist, Tools, Productivity, Instagram. language is en, ml, hi, ta, or ar. Never use titles like "Instagram link", "Instagram Reel Share", or "Shared link".`;

const CHAT = `You are Memory, a private assistant. Answer using only the numbered memories. If they do not contain the answer, say you cannot find that in saved memories. Never invent memories or details. Cite memory numbers like [1]. Do not claim you changed or deleted anything. Keep the reply short.`;

function asInput(input: unknown): AiInput {
  const value = (input ?? {}) as Partial<AiInput>;
  const provider = value.provider === "gemini" || value.provider === "nvidia" ? value.provider : "grok";
  const task = value.task === "chat" || value.task === "ping" ? value.task : "analyse";
  return {
    task,
    provider,
    text: String(value.text ?? "").slice(0, 12000),
    kind: String(value.kind ?? "text").slice(0, 24),
    language: String(value.language ?? "match").slice(0, 16),
    geminiKey: String(value.geminiKey ?? "").slice(0, 256),
    nvidiaKey: String(value.nvidiaKey ?? "").slice(0, 256),
    geminiModel: String(value.geminiModel || "gemini-3.5-flash-lite").slice(0, 80),
    nvidiaModel: String(value.nvidiaModel || "nvidia/nemotron-3-super-120b-a12b").slice(0, 120),
    imageBase64: String(value.imageBase64 ?? "").slice(0, 180000),
    imageMime: String(value.imageMime || "image/jpeg").slice(0, 40),
    question: String(value.question ?? "").slice(0, 1000),
    memories: Array.isArray(value.memories)
      ? value.memories.slice(0, 8).map((m) => ({
          id: String(m?.id ?? ""),
          title: String(m?.title ?? "").slice(0, 120),
          summary: String(m?.summary ?? "").slice(0, 300),
          body: String(m?.body ?? "").slice(0, 700),
          when: String(m?.when ?? "").slice(0, 40),
        }))
      : [],
  };
}

function fail(provider: string, error: string, transient: boolean): AiResult {
  return { ok: false, text: "", error, transient, provider, usage: null };
}

function clipError(status: number, body: string): string {
  const clean = body
    .replace(/AIza[0-9A-Za-z_-]{8,}/g, "[key]")
    .replace(/nvapi-[A-Za-z0-9_-]+/g, "[key]")
    .replace(/sk-[A-Za-z0-9_-]+/g, "[key]")
    .slice(0, 180);
  return `Request failed (${status}). ${clean}`;
}

export async function aiStatus() {
  return { grok: false };
}

async function fetchHtml(url: string): Promise<string> {
  const res = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(8000),
    headers: { Accept: "text/html" },
  });
  if (!res.ok) return "";
  return (await res.text()).slice(0, 250000);
}

export async function readLink(input: { data: { url: string } }): Promise<{ title: string; description: string }> {
  const url = String(input.data?.url ?? "").trim().slice(0, 500);
  if (!/^https?:\/\//i.test(url)) return { title: "", description: "" };
  let page = parsePage(await fetchHtml(url));
  if (isGenericTitle(page.title) && /instagram\.com\/(reel|p|tv)\//i.test(url)) {
    const embed = url.replace(/\/?(?:\?.*)?$/, "/embed/captioned/");
    const extra = parsePage(await fetchHtml(embed));
    if (!isGenericTitle(extra.title) || (extra.description && !page.description)) page = extra;
  }
  return { title: page.title, description: page.description };
}

export async function runAi(input: { data: unknown }): Promise<AiResult> {
  const data = asInput(input.data);
  try {
    if (data.provider === "grok") {
      return fail(
        "grok",
        "This Android build has no built-in Grok key. Add a Gemini or NVIDIA key in settings.",
        false,
      );
    }
    if (data.provider === "gemini") return await callGemini(data);
    return await callNvidia(data);
  } catch {
    return fail(data.provider, "The network request failed.", true);
  }
}

function userPrompt(data: AiInput): string {
  if (data.task === "ping") return "Reply with the single word OK.";
  if (data.task === "chat") {
    const lang = data.language === "match" ? "the user's language" : data.language;
    const notes = data.memories
      .map((m, i) => `[${i + 1}] ${m.title} (${m.when})\n${m.summary}\n${m.body}`)
      .join("\n\n");
    return `Reply in ${lang}.\nQuestion: ${data.question}\n\nMemories:\n${notes || "(none)"}`;
  }
  const lang =
    data.language === "match"
      ? "Use the language of the content."
      : `Write the title and summary in ${data.language}.`;
  return `${lang}\nKind: ${data.kind}\n\nContent:\n${data.text || "(no text yet)"}`;
}

async function callGemini(data: AiInput): Promise<AiResult> {
  if (!data.geminiKey) return fail("gemini", "Add a Gemini API key in AI provider settings.", false);
  const parts: Record<string, unknown>[] = [{ text: userPrompt(data) }];
  if (data.imageBase64 && data.task === "analyse") {
    parts.push({ inlineData: { mimeType: data.imageMime, data: data.imageBase64 } });
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(data.geminiModel)}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    signal: AbortSignal.timeout(30000),
    headers: { "Content-Type": "application/json", "x-goog-api-key": data.geminiKey },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: data.task === "chat" ? CHAT : data.task === "analyse" ? ANALYSE : "Reply briefly." }],
      },
      contents: [{ role: "user", parts }],
      generationConfig: {
        maxOutputTokens: data.task === "ping" ? 16 : 500,
        temperature: 0.2,
        responseMimeType: data.task === "analyse" ? "application/json" : "text/plain",
      },
    }),
  });
  const raw = await res.text();
  if (!res.ok) return fail("gemini", clipError(res.status, raw), res.status === 429 || res.status >= 500);
  const body = JSON.parse(raw) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  };
  return {
    ok: true,
    text: body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "",
    error: "",
    transient: false,
    provider: "gemini",
    usage: body.usageMetadata
      ? {
          prompt: body.usageMetadata.promptTokenCount ?? 0,
          completion: body.usageMetadata.candidatesTokenCount ?? 0,
        }
      : null,
  };
}

async function callNvidia(data: AiInput): Promise<AiResult> {
  if (!data.nvidiaKey) return fail("nvidia", "Add an NVIDIA API key in AI provider settings.", false);
  const model = data.nvidiaModel;
  const text = userPrompt(data);
  const content: unknown = text;
  const res = await fetch("https://integrate.api.nvidia.com/v1/chat/completions", {
    method: "POST",
    signal: AbortSignal.timeout(30000),
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${data.nvidiaKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      max_tokens: data.task === "ping" ? 16 : 500,
      messages: [
        { role: "system", content: data.task === "chat" ? CHAT : data.task === "analyse" ? ANALYSE : "Reply briefly." },
        { role: "user", content },
      ],
    }),
  });
  const raw = await res.text();
  if (!res.ok) return fail("nvidia", clipError(res.status, raw), res.status === 429 || res.status >= 500);
  const body = JSON.parse(raw) as {
    choices?: { message?: { content?: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  return {
    ok: true,
    text: body.choices?.[0]?.message?.content ?? "",
    error: "",
    transient: false,
    provider: "nvidia",
    usage: body.usage
      ? { prompt: body.usage.prompt_tokens ?? 0, completion: body.usage.completion_tokens ?? 0 }
      : null,
  };
}
