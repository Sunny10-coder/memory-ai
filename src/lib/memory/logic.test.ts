import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  RETENTION_MS,
  classifySaved,
  canonicalCollection,
  cosine,
  detectLanguage,
  embed,
  formatWhen,
  isRecycleExpired,
  localAnalyse,
  parseModelJson,
  parsePage,
  planQuery,
  searchMemories,
  suggestCollection,
} from "./logic.ts";
import type { Memory } from "./types.ts";

function memory(partial: Partial<Memory> & Pick<Memory, "id" | "title" | "body">): Memory {
  return {
    kind: "text",
    summary: "",
    tags: [],
    language: "en",
    ocr: "",
    collectionIds: [],
    sourceApp: "",
    sourceUrl: "",
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    deletedAt: null,
    status: "completed",
    statusError: "",
    attempts: 0,
    nextRetryAt: null,
    attachments: [],
    thumbId: null,
    embedding: [],
    embedModel: "",
    contentHash: "",
    reminderAt: null,
    reminderSeen: false,
    reminderNotified: false,
    provider: "local",
    ...partial,
  };
}

describe("memory logic", () => {
  it("detects Malayalam, Arabic, Hindi and Tamil", () => {
    assert.equal(detectLanguage("എന്റെ യാത്ര"), "ml");
    assert.equal(detectLanguage("مرحبا بك"), "ar");
    assert.equal(detectLanguage("नमस्ते दोस्त"), "hi");
    assert.equal(detectLanguage("வணக்கம்"), "ta");
    assert.equal(detectLanguage("hello"), "en");
  });

  it("expires recycle bin items after 30 days", () => {
    const deleted = 1_000;
    assert.equal(isRecycleExpired(deleted, deleted + RETENTION_MS - 1), false);
    assert.equal(isRecycleExpired(deleted, deleted + RETENTION_MS), true);
  });

  it("parses fenced model json and rejects empty titles", () => {
    const parsed = parseModelJson('```json\n{"title":"Dubai trip","summary":"Notes","tags":["dubai"],"language":"en","collection":"travel","ocr":""}\n```');
    assert.equal(parsed?.title, "Dubai trip");
    assert.equal(parsed?.collection, "Travel");
    assert.equal(parseModelJson('{"summary":"no title"}'), null);
  });

  it("builds a local title from the first line", () => {
    const result = localAnalyse({
      text: "Buy oat milk and coffee\nFrom the marina shop",
      kind: "text",
    });
    assert.equal(result.title, "Buy oat milk and coffee");
    assert.equal(result.collection, "Shopping");
  });

  it("decodes named HTML entities in page titles", () => {
    const page = parsePage("<title>Tom &amp; Jerry &quot;Best&quot; &apos;90s &lt;3 &gt;2</title>");
    assert.equal(page.title, "Tom & Jerry \"Best\" '90s <3 >2");
    assert.equal(parsePage("<title>&amp;quot;&#39;&#x27;</title>").title, "&quot;''");
  });

  it("names a link from the page title and its use", () => {
    const page = parsePage(
      '<html><title>Instagram</title><meta property="og:title" content="50 Claude animations. FREE 3D included" /><meta property="og:description" content="A pack of Claude animations for product videos." /></html>',
    );
    assert.equal(page.title, "50 Claude animations. FREE 3D included");
    const note = localAnalyse({
      text: `Title: ${page.title}\nAbout: ${page.description}\nLink: https://instagram.com/reel/abc`,
      kind: "share",
    });
    assert.equal(note.title.startsWith("50 Claude animations"), true);
    assert.match(note.summary, /product videos/);
    assert.equal(note.title.includes("Instagram Reel"), false);
  });

  it("files a github link, promo, movie and tool into their own folders", () => {
    const repo = classifySaved("Check https://github.com/vitejs/vite");
    assert.equal(repo.folder, "GitHub");
    assert.ok(repo.tags.includes("app development"));
    assert.ok(repo.tags.includes("productivity"));
    assert.equal(classifySaved("Weekend promo code, 50% off").folder, "Promo");
    assert.equal(classifySaved("Save this movie trailer for Friday").folder, "Movie watchlist");
    const tool = classifySaved("A CLI tool for the build");
    assert.equal(tool.folder, "Tools");
    assert.ok(tool.tags.includes("app development"));
  });

  it("only auto-collects when a category is confident", () => {
    assert.equal(suggestCollection("flight to Dubai").confident, true);
    assert.equal(suggestCollection("flight to Dubai").name, "Travel");
    assert.equal(suggestCollection("hello there").confident, false);
    assert.equal(canonicalCollection("work"), "Work");
  });

  it("plans voice notes from last week and specific phone lookups", () => {
    const now = new Date("2026-11-15T12:00:00Z").getTime();
    const voice = planQuery("Show my voice notes from last week", now);
    assert.equal(voice.kind, "voice");
    assert.ok(voice.since && voice.since < now);
    const phone = planQuery("Find the image containing this phone number", now);
    assert.equal(phone.kind, "image");
    assert.equal(phone.specific, true);
  });

  it("searches tags offline and does not invent a phone-number hit", () => {
    const now = Date.now();
    const items = [
      memory({
        id: "1",
        title: "Marina project",
        body: "Timeline for the booth",
        tags: ["project"],
        embedding: embed("marina project booth timeline"),
        createdAt: now,
      }),
    ];
    assert.equal(searchMemories(items, "project", now).hits.length, 1);
    assert.equal(searchMemories(items, "phone number 0501234567", now).hits.length, 0);
  });

  it("embeds stably and scores identical text as similar", () => {
    const a = embed("travel tickets hotel dubai");
    const b = embed("travel tickets hotel dubai");
    assert.equal(a.length, 128);
    assert.ok(cosine(a, b) > 0.99);
  });

  it("formats same-day times like the memory feed", () => {
    const now = new Date(2026, 10, 15, 15, 0, 0).getTime();
    const ts = new Date(2026, 10, 15, 13, 14, 0).getTime();
    assert.equal(formatWhen(ts, now), "1:14 pm");
  });
});
