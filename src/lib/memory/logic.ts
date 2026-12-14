import type { Analysis, Memory, MemoryKind } from "./types.ts";

export const COLLECTION_NAMES = [
  "Personal",
  "Work",
  "Travel",
  "Family",
  "Documents",
  "Shopping",
  "Ideas",
  "Learning",
  "Entertainment",
  "GitHub",
  "Promo",
  "Movie watchlist",
  "Tools",
  "Productivity",
  "Instagram",
] as const;

export const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
export const EMBED_DIMS = 128;
export const EMBED_MODEL = "local-hash-v1";

const STOP = new Set(
  "the a an and or of to for in on at from with by this that these those my your our their was were are is it be as if so not just about into over after before than then you me we they i do did".split(
    " ",
  ),
);

const FILLER = new Set(
  "show find please memory memories related containing content saved save yesterday today week month last this what who where when why how which notes note voice audio recording image images photo photos picture pictures screenshot gallery text pdf document documents file files instagram whatsapp telegram youtube chrome post from about summarise summarize summary".split(
    " ",
  ),
);

export function isRecycleExpired(deletedAt: number, now: number): boolean {
  return now - deletedAt >= RETENTION_MS;
}

export function detectLanguage(text: string): string {
  if (/[\u0600-\u06FF]/.test(text)) return "ar";
  if (/[\u0D00-\u0D7F]/.test(text)) return "ml";
  if (/[\u0B80-\u0BFF]/.test(text)) return "ta";
  if (/[\u0900-\u097F]/.test(text)) return "hi";
  return "en";
}

export function suggestCollection(text: string): { name: string; confident: boolean } {
  const low = text.toLowerCase();
  const rules: [RegExp, string][] = [
    [/flight|hotel|airport|travel|trip|visa|itinerary/, "Travel"],
    [/invoice|receipt|passport|pdf|contract|document/, "Documents"],
    [/buy|price|order|shop|cart|grocery|amazon/, "Shopping"],
    [/mom|dad|family|birthday|daughter|son|wife|husband/, "Family"],
    [/meeting|deadline|office|client|sprint|work|project/, "Work"],
    [/idea|brainstorm|concept/, "Ideas"],
    [/learn|course|study|lecture|homework|lesson/, "Learning"],
    [/movie|song|music|netflix|show|game|episode/, "Entertainment"],
  ];
  for (const [re, name] of rules) {
    if (re.test(low)) return { name, confident: true };
  }
  return { name: "Personal", confident: false };
}

export function classifySaved(text: string): { folder: string; tags: string[]; confident: boolean } {
  const low = text.toLowerCase();
  let host = "";
  try {
    const url = firstUrl(text);
    host = url ? new URL(url).hostname.replace(/^www\./, "") : "";
  } catch {
    host = "";
  }
  const hit = (folder: string, tags: string[]) => ({ folder, tags, confident: true });
  if (host === "github.com" || host.endsWith(".github.com") || /\bgithub\b/.test(low)) {
    return hit("GitHub", ["app development", "tool", "productivity"]);
  }
  if (/\b(promo|promotion|discount|coupon|voucher|% off|%\s*off)\b/.test(low)) {
    return hit("Promo", ["promo", "shopping"]);
  }
  if (
    /(^|\.)((youtube\.com)|(youtu\.be)|(netflix\.com)|(imdb\.com))$/.test(host) ||
    /\b(movie|film|watchlist|trailer|cinema)\b/.test(low)
  ) {
    return hit("Movie watchlist", ["movie", "watchlist", "entertainment"]);
  }
  if (
    /\b(toolkit|sdk|cli|plugin|framework|tool)\b/.test(low) ||
    /(^|\.)((npmjs\.com)|(pypi\.org))$/.test(host)
  ) {
    return hit("Tools", ["tool", "app development", "productivity"]);
  }
  if (/\b(app development|developer|coding|react native)\b/.test(low)) {
    return hit("Tools", ["app development", "productivity"]);
  }
  if (/\bproductivity\b/.test(low)) return hit("Productivity", ["productivity"]);
  const suggested = suggestCollection(text);
  if (suggested.confident) return { folder: suggested.name, tags: [suggested.name.toLowerCase()], confident: true };
  if (host) {
    const brand = host.split(".")[0] || "Links";
    const folder = brand.charAt(0).toUpperCase() + brand.slice(1);
    return { folder, tags: ["link"], confident: true };
  }
  return { folder: "", tags: [], confident: false };
}

export function canonicalCollection(name: string): string {
  return suggestCollection(name).confident
    ? suggestCollection(name).name
    : COLLECTION_NAMES.find((c) => c.toLowerCase() === name.trim().toLowerCase()) ??
        (suggestCollection(name).name === "Personal" && !/^personal$/i.test(name.trim())
          ? "Personal"
          : suggestCollection(name).name);
}

export function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export function keywords(text: string): string[] {
  const counts = new Map<string, number>();
  for (const raw of text.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    if (raw.length < 3 || STOP.has(raw) || /^\d+$/.test(raw)) continue;
    counts.set(raw, (counts.get(raw) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([word]) => word);
}

function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

function clipWords(text: string, words: number): string {
  const parts = text.replace(/\s+/g, " ").trim().split(" ");
  if (parts.length <= words) return parts.join(" ");
  return `${parts.slice(0, words).join(" ")}…`;
}

export function localAnalyse(input: {
  text: string;
  kind: MemoryKind | string;
  filename?: string;
}): Analysis {
  const text = input.text.trim();
  const language = detectLanguage(text);
  const sorted = classifySaved(`${text} ${input.filename ?? ""}`);
  const suggestion = suggestCollection(`${text} ${input.filename ?? ""}`);
  const tags = [...new Set([...sorted.tags, ...keywords(text)])].slice(0, 8);
  const titled = text.match(/^Title:\s*(.+)$/m)?.[1]?.trim() ?? "";
  const about = text.match(/^About:\s*(.+)$/m)?.[1]?.trim() ?? "";
  const line = text
    .split(/\n/)
    .map((s) => s.trim())
    .find((s) => s.length > 2 && !/^https?:\/\//i.test(s) && !/^(title|about|link):/i.test(s));
  let title = "";
  if (titled && !isGenericTitle(titled)) title = clipWords(cleanLinkTitle(titled), 10);
  else if (about && !isGenericTitle(about)) title = clipWords(cleanLinkTitle(about.split(/[.!?]/)[0] ?? about), 10);
  else if (line && !isGenericTitle(line)) title = clipWords(line, 8);
  else if (input.filename) title = input.filename.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ");
  else if (input.kind === "voice") title = "Voice note";
  else if (input.kind === "image" || input.kind === "camera") title = "Photo";
  else if (input.kind === "file") title = "File";
  else title = "Memory";
  const use = useCase(sorted.confident ? sorted.folder : suggestion.name);
  const summary = about
    ? clip(`${about}${use ? ` ${use}` : ""}`, 220)
    : line && !isGenericTitle(line)
      ? clip(line, 160)
      : input.kind === "voice"
        ? "Audio saved on this device."
        : input.kind === "image" || input.kind === "camera"
          ? "Image saved on this device."
          : "Saved on this device.";
  return {
    title,
    summary,
    tags,
    language,
    collection: sorted.confident ? sorted.folder : suggestion.confident ? suggestion.name : "",
    ocr: "",
  };
}

export function parseModelJson(raw: string): Analysis | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced?.[1] ?? trimmed;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const value = JSON.parse(body.slice(start, end + 1)) as Record<string, unknown>;
    if (!value || typeof value.title !== "string" || !value.title.trim()) return null;
    const tags = Array.isArray(value.tags)
      ? value.tags.map((tag) => String(tag).trim()).filter(Boolean).slice(0, 8)
      : [];
    const collection = canonicalCollection(String(value.collection ?? "Personal"));
    return {
      title: String(value.title).trim().slice(0, 80),
      summary: String(value.summary ?? "").trim().slice(0, 400),
      tags,
      language: String(value.language ?? "en").trim().slice(0, 8) || "en",
      collection,
      ocr: String(value.ocr ?? "").trim().slice(0, 4000),
    };
  } catch {
    return null;
  }
}

function hashToken(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function embed(text: string): number[] {
  const v = new Float64Array(EMBED_DIMS);
  const tokens = text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 1 && !STOP.has(t));
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i] ?? "";
    const h = hashToken(token);
    v[h % EMBED_DIMS] += 1;
    v[(h >>> 8) % EMBED_DIMS] += 0.5;
    const next = tokens[i + 1];
    if (next) {
      const bg = hashToken(`${token}_${next}`);
      v[bg % EMBED_DIMS] += 0.75;
    }
  }
  let norm = 0;
  for (const x of v) norm += x * x;
  norm = Math.sqrt(norm) || 1;
  return Array.from(v, (x) => Math.round((x / norm) * 1000) / 1000);
}

export function cosine(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    dot += av * bv;
    na += av * av;
    nb += bv * bv;
  }
  if (!na || !nb) return 0;
  return dot / Math.sqrt(na * nb);
}

export type QueryPlan = {
  terms: string[];
  kind?: "voice" | "image" | "text" | "file";
  source?: string;
  since?: number;
  until?: number;
  mode: "search" | "summarize";
  specific: boolean;
};

const SOURCES = ["instagram", "whatsapp", "telegram", "youtube", "chrome", "gallery"];

export function planQuery(raw: string, now: number): QueryPlan {
  const q = raw.trim().toLowerCase();
  const mode: QueryPlan["mode"] =
    /\b(summarise|summarize|summary)\b/.test(q) ? "summarize" : "search";
  let kind: QueryPlan["kind"];
  if (/\b(voice|audio|recording)\b/.test(q)) kind = "voice";
  else if (/\b(image|images|photo|photos|picture|pictures|screenshot|gallery)\b/.test(q))
    kind = "image";
  else if (/\b(pdf|document|documents|file|files)\b/.test(q)) kind = "file";
  else if (/\b(note|notes|text)\b/.test(q)) kind = "text";
  const source = SOURCES.find((item) => q.includes(item));
  const day = 86400000;
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const sod = start.getTime();
  let since: number | undefined;
  let until: number | undefined;
  if (/\byesterday\b/.test(q)) {
    since = sod - day;
    until = sod;
  } else if (/\blast week\b/.test(q)) since = now - 7 * day;
  else if (/\bthis week\b/.test(q)) {
    const dayOf = (start.getDay() + 6) % 7;
    since = sod - dayOf * day;
  } else if (/\bthis month\b/.test(q)) {
    since = new Date(start.getFullYear(), start.getMonth(), 1).getTime();
  } else if (/\blast month\b/.test(q)) {
    since = new Date(start.getFullYear(), start.getMonth() - 1, 1).getTime();
    until = new Date(start.getFullYear(), start.getMonth(), 1).getTime();
  } else if (/\btoday\b/.test(q)) since = sod;
  const terms = q
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 2 && !STOP.has(word) && !FILLER.has(word) && word !== source);
  return {
    terms,
    kind,
    source,
    since,
    until,
    mode,
    specific: /\d{5,}/.test(q) || /\bphone number\b/.test(q) || /\bexactly\b/.test(q),
  };
}

export function wantsAssistant(query: string, plan: QueryPlan): boolean {
  const q = query.trim();
  if (!q) return false;
  if (plan.mode === "summarize") return true;
  return /^(what|who|where|when|why|how|which|did|do|is|are|can|could)\b/i.test(q) || q.endsWith("?");
}

function haystack(m: Memory): string {
  return [m.title, m.summary, m.tags.join(" "), m.body, m.ocr, m.sourceApp, m.sourceUrl]
    .join("\n")
    .toLowerCase();
}

function kindOk(m: Memory, kind: QueryPlan["kind"]): boolean {
  if (!kind) return true;
  if (kind === "voice") return m.kind === "voice";
  if (kind === "image") {
    return (
      m.kind === "image" ||
      m.kind === "camera" ||
      m.attachments.some((a) => a.mime.startsWith("image/"))
    );
  }
  if (kind === "text") return m.kind === "text" || m.kind === "share";
  if (kind === "file") return m.kind === "file" || m.attachments.some((a) => a.role === "file");
  return true;
}

function passesPlan(m: Memory, plan: QueryPlan): boolean {
  if (!kindOk(m, plan.kind)) return false;
  if (plan.since && m.createdAt < plan.since) return false;
  if (plan.until && m.createdAt >= plan.until) return false;
  if (plan.source) {
    const blob = `${m.sourceApp} ${m.sourceUrl} ${m.body}`.toLowerCase();
    if (!blob.includes(plan.source)) return false;
  }
  return true;
}

export function searchMemories(
  items: Memory[],
  query: string,
  now: number,
): { hits: Memory[]; plan: QueryPlan; semantic: boolean } {
  const plan = planQuery(query, now);
  const q = query.trim();
  if (!q) return { hits: [], plan, semantic: false };
  const alive = items.filter((m) => !m.deletedAt);
  const pool = alive.filter((m) => passesPlan(m, plan));
  const hasConstraint = Boolean(plan.kind || plan.source || plan.since || plan.until);
  let hits = pool;
  if (plan.terms.length) {
    hits = pool.filter((m) => {
      const hay = haystack(m);
      return plan.terms.every((term) => hay.includes(term));
    });
  } else if (!hasConstraint) {
    hits = [];
  }
  if (!hits.length && !plan.specific && plan.terms.length) {
    const vector = embed(plan.terms.join(" "));
    const ranked = pool
      .map((m) => ({ m, score: m.embedding.length ? cosine(vector, m.embedding) : 0 }))
      .filter((row) => row.score > 0.34)
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map((row) => row.m);
    if (ranked.length) return { hits: ranked, plan, semantic: true };
  }
  return {
    hits: hits.slice().sort((a, b) => b.createdAt - a.createdAt),
    plan,
    semantic: false,
  };
}

export function relatedMemories(items: Memory[], current: Memory, limit = 3): Memory[] {
  if (!current.embedding.length) return [];
  return items
    .filter((m) => m.id !== current.id && !m.deletedAt && m.embedding.length)
    .map((m) => ({ m, score: cosine(current.embedding, m.embedding) }))
    .filter((row) => row.score > 0.42)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((row) => row.m);
}

export function formatWhen(ts: number, now = Date.now()): string {
  const d = new Date(ts);
  const n = new Date(now);
  const same =
    d.getFullYear() === n.getFullYear() &&
    d.getMonth() === n.getMonth() &&
    d.getDate() === n.getDate();
  if (same) {
    let h = d.getHours();
    const m = d.getMinutes().toString().padStart(2, "0");
    const ap = h >= 12 ? "pm" : "am";
    h = h % 12 || 12;
    return `${h}:${m} ${ap}`;
  }
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[d.getMonth()]} ${d.getDate()}`;
}

export function sourceLabel(m: Memory): string {
  if (m.sourceApp) return m.sourceApp;
  if (m.kind === "voice") return "Voice note";
  if (m.kind === "image" || m.kind === "camera") return "Gallery";
  if (m.kind === "file") return "File";
  if (m.kind === "share") return "Share";
  return "Text";
}

export function isGallery(m: Memory): boolean {
  return (
    m.kind === "image" ||
    m.kind === "camera" ||
    m.attachments.some((a) => a.mime.startsWith("image/") && a.role !== "thumb")
  );
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

export function firstUrl(text: string): string {
  const match = text.match(/https?:\/\/[^\s)]+/);
  return match?.[0] ?? "";
}

export function isGenericTitle(title: string): boolean {
  const clean = title.trim();
  if (!clean || /^https?:/i.test(clean)) return true;
  return /^(instagram|facebook|tiktok|youtube|twitter|shared|share|reel|link|memory)(\b|[\s|•:-])/i.test(clean) &&
    clean.split(/\s+/).length <= 6;
}

export function isGenericSummary(text: string): boolean {
  return /shared .{0,40}link|instagram reel|saved on this device/i.test(text) && text.length < 140;
}

export function cleanLinkTitle(title: string): string {
  return title
    .replace(/\s*[|•·]\s*Instagram.*$/i, "")
    .replace(/\s+on Instagram:?\s*/i, " ")
    .replace(/^Instagram\s*[|•:-]\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function decodeEntities(value: string): string {
  // Decode named entities, then numeric ones.
  // Decode &amp; last so an escaped entity is not decoded twice.
    const named: Record<string, string> = { quot: '"', apos: "'", lt: "<", gt: ">" };
    return value
    .replace(/&(quot|apos|lt|gt);/g, (_, name) => named[name] ?? _)
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");
}

export function parsePage(html: string): { title: string; description: string } {
  const meta = (key: string) => {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
    const tag = tags.find((item) => new RegExp(`(?:property|name)\\s*=\\s*["']${escaped}["']`, "i").test(item));
    const content = tag?.match(/content\s*=\s*["']([^"']*)["']/i)?.[1] ?? "";
    return decodeEntities(content).replace(/\s+/g, " ").trim();
  };
  const rawTitle = decodeEntities(html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? "").replace(/\s+/g, " ").trim();
  let title = cleanLinkTitle(meta("og:title") || meta("twitter:title") || rawTitle);
  const description = cleanLinkTitle(meta("og:description") || meta("twitter:description") || meta("description"));
  if (isGenericTitle(title) && description && !isGenericTitle(description)) {
    title = cleanLinkTitle(description.split(/[.!?]/)[0] ?? description);
  }
  return { title: title.slice(0, 140), description: description.slice(0, 500) };
}

function useCase(folder: string): string {
  if (folder === "GitHub") return "Use it as a reference when building or reviewing an app.";
  if (folder === "Tools") return "Use it when you need that tool for app development or daily work.";
  if (folder === "Promo") return "Use it when you want to claim the offer.";
  if (folder === "Movie watchlist") return "Keep it here to watch later.";
  if (folder === "Productivity") return "Use it to get more done.";
  return "";
}

export function providerChain(
  primary: "grok" | "gemini" | "nvidia" | "local",
  fallback: boolean,
  grok: boolean,
  hasGemini: boolean,
  hasNvidia: boolean,
): ("grok" | "gemini" | "nvidia" | "local")[] {
  const chain: ("grok" | "gemini" | "nvidia" | "local")[] = [];
  const add = (id: "grok" | "gemini" | "nvidia" | "local") => {
    if (id === "grok" && !grok) return;
    if (id === "gemini" && !hasGemini) return;
    if (id === "nvidia" && !hasNvidia) return;
    if (!chain.includes(id)) chain.push(id);
  };
  add(primary);
  if (fallback) {
    add("grok");
    add("gemini");
    add("nvidia");
  }
  if (!chain.length) chain.push("local");
  return chain;
}

export function languageName(code: string): string {
  const names: Record<string, string> = {
    match: "Match content",
    en: "English",
    ml: "Malayalam",
    hi: "Hindi",
    ta: "Tamil",
    ar: "Arabic",
  };
  return names[code] ?? "English";
}

export function speechCode(code: string): string {
  const map: Record<string, string> = {
    en: "en-US",
    ml: "ml-IN",
    hi: "hi-IN",
    ta: "ta-IN",
    ar: "ar-SA",
  };
  return map[code] ?? "en-US";
}
