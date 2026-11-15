import { create } from "zustand";
import { runAi, aiStatus, readLink, type AiResult } from "./ai.functions.ts";
import {
  blobUrl,
  db,
  dropBlobUrls,
  hashPin,
  loadPrefs,
  loadSecrets,
  savePrefs,
  saveSecret,
  sha256,
} from "./db.ts";
import {
  EMBED_MODEL,
  embed,
  estimateTokens,
  firstUrl,
  formatWhen,
  isGenericSummary,
  isGenericTitle,
  isRecycleExpired,
  localAnalyse,
  parseModelJson,
  providerChain,
  sameName,
} from "./logic.ts";
import {
  defaultPrefs,
  type ChatMessage,
  type Collection,
  type Memory,
  type MemoryKind,
  type Prefs,
} from "./types.ts";

export type Secrets = { gemini: string; nvidia: string };

type CaptureFile = { file: File; role: "original" | "audio" | "file" };

export type CaptureInput = {
  kind: MemoryKind;
  body?: string;
  sourceApp?: string;
  sourceUrl?: string;
  createdAt?: number;
  files?: CaptureFile[];
  editingId?: string;
  collection?: string;
  tags?: string[];
};

type MemoryStore = {
  ready: boolean;
  memories: Memory[];
  collections: Collection[];
  chats: ChatMessage[];
  prefs: Prefs;
  secrets: Secrets;
  grok: boolean;
  unlocked: boolean;
  toast: string;
  consentId: string | null;
  searches: string[];
  hydrate: () => Promise<void>;
  flash: (message: string) => void;
  setPref: (patch: Partial<Prefs>) => Promise<void>;
  setSecret: (which: "gemini" | "nvidia", value: string) => Promise<void>;
  capture: (input: CaptureInput) => Promise<string | null>;
  reanalyse: (id: string) => Promise<void>;
  allowCloud: (allow: boolean) => Promise<void>;
  dismissConsent: () => Promise<void>;
  softDelete: (ids: string[]) => Promise<void>;
  restore: (ids: string[]) => Promise<void>;
  purge: (ids: string[]) => Promise<void>;
  emptyRecycle: () => Promise<void>;
  setReminder: (id: string, when: number | null) => Promise<void>;
  dismissReminder: (id: string) => Promise<void>;
  createCollection: (name: string) => Promise<string | null>;
  renameCollection: (id: string, name: string) => Promise<void>;
  deleteCollection: (id: string) => Promise<void>;
  mergeCollections: (fromId: string, intoId: string) => Promise<void>;
  toggleCollection: (memoryId: string, collectionId: string) => Promise<void>;
  ask: (question: string, memoryIds: string[]) => Promise<void>;
  clearChats: () => Promise<void>;
  rememberSearch: (query: string) => Promise<void>;
  testProvider: (provider: "grok" | "gemini" | "nvidia") => Promise<string>;
  exportBackup: (passphrase: string) => Promise<void>;
  importBackup: (file: File, passphrase: string) => Promise<string>;
  wipe: () => Promise<void>;
  setPin: (pin: string) => Promise<void>;
  clearPin: (pin: string) => Promise<boolean>;
  unlock: (pin: string) => Promise<boolean>;
  lock: () => void;
  kick: () => void;
};

const BACKOFF = [5000, 15000, 45000, 120000];
let booted = false;
let pumping = false;

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  const index = list.findIndex((row) => row.id === item.id);
  if (index < 0) return [item, ...list];
  const next = list.slice();
  next[index] = item;
  return next;
}

async function makeThumb(blob: Blob): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(blob);
    const max = 480;
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bmp.width * scale));
    canvas.height = Math.max(1, Math.round(bmp.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return blob;
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    const thumb = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((file) => resolve(file), "image/jpeg", 0.72),
    );
    return thumb ?? blob;
  } catch {
    return blob;
  }
}

async function imagePreview(id: string | null): Promise<{ base64: string; mime: string } | null> {
  if (!id) return null;
  const blob = await db.getBlob(id);
  if (!blob) return null;
  const thumb = await makeThumb(blob);
  const data = await blobToBase64(thumb);
  return data ? { base64: data, mime: "image/jpeg" } : null;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const value = String(reader.result ?? "");
      resolve(value.split(",")[1] ?? "");
    };
    reader.onerror = () => resolve("");
    reader.readAsDataURL(blob);
  });
}

async function readFileText(file: File): Promise<string> {
  if (file.type.startsWith("text/") || /\.(txt|md|csv|json|log)$/i.test(file.name)) {
    return (await file.text()).slice(0, 20000);
  }
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
    const raw = new TextDecoder("latin1").decode(await file.arrayBuffer());
    const out: string[] = [];
    const re = /\((?:\\.|[^\\)]){2,}\)/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(raw)) && out.join(" ").length < 20000) {
      const inner = match[0]
        .slice(1, -1)
        .replace(/\\n/g, " ")
        .replace(/\\[()\\]/g, (s) => s.slice(1));
      if (/[A-Za-z\u00C0-\uFFFF]{3,}/.test(inner)) out.push(inner);
    }
    return out.join(" ").replace(/\s+/g, " ").slice(0, 20000);
  }
  return "";
}

function b64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export const useMemory = create<MemoryStore>((set, get) => {
  async function writeMemory(memory: Memory) {
    await db.putMemory(memory);
    set({ memories: upsert(get().memories, memory) });
  }

  async function ensureCollection(name: string, aiGenerated: boolean, coverId: string | null) {
    const clean = name.trim();
    if (!clean) return null;
    const existing = get().collections.find((c) => sameName(c.name, clean));
    if (existing) {
      if (!existing.coverMemoryId && coverId) {
        const next = { ...existing, coverMemoryId: coverId };
        await db.putCollection(next);
        set({ collections: upsert(get().collections, next) });
      }
      return existing.id;
    }
    const created: Collection = {
      id: crypto.randomUUID(),
      name: clean,
      createdAt: Date.now(),
      aiGenerated,
      coverMemoryId: coverId,
    };
    await db.putCollection(created);
    set({ collections: [created, ...get().collections] });
    return created.id;
  }

  async function finishLocal(memory: Memory, confidentCollection: boolean) {
    let collectionIds = memory.collectionIds;
    if (confidentCollection && memory.tags.length >= 0) {
      const analysis = localAnalyse({
        text: `${memory.body}\n${memory.ocr}`,
        kind: memory.kind,
      });
      if (analysis.collection) {
        const cover = memory.thumbId ? memory.id : null;
        const id = await ensureCollection(analysis.collection, true, cover);
        if (id && !collectionIds.includes(id)) collectionIds = [...collectionIds, id];
      }
    }
    const next: Memory = {
      ...memory,
      collectionIds,
      embedding: embed([memory.title, memory.summary, memory.body, memory.ocr, memory.tags.join(" ")].join("\n")),
      embedModel: EMBED_MODEL,
      status: "completed",
      provider: "local",
      statusError: "",
      updatedAt: Date.now(),
    };
    await writeMemory(next);
  }

  async function attachLink(memory: Memory): Promise<Memory> {
    const url = memory.sourceUrl || firstUrl(memory.body);
    if (!url || memory.body.includes("Title:")) return memory;
    try {
      const meta = await readLink({ data: { url } });
      if (!meta.title && !meta.description) return memory;
      if (isGenericTitle(meta.title) && isGenericTitle(meta.description || meta.title)) return memory;
      const note = [
        meta.title ? `Title: ${meta.title}` : "",
        meta.description ? `About: ${meta.description}` : "",
        `Link: ${url}`,
      ]
        .filter(Boolean)
        .join("\n");
      const body = `${note}\n\n${memory.body}`.slice(0, 20000);
      const local = localAnalyse({ text: body, kind: memory.kind });
      const next: Memory = {
        ...memory,
        body,
        sourceUrl: memory.sourceUrl || url,
        title: !isGenericTitle(local.title) ? local.title : memory.title,
        summary:
          !isGenericSummary(local.summary) && (isGenericTitle(memory.title) || isGenericSummary(memory.summary))
            ? local.summary
            : memory.summary,
        tags: [...new Set([...local.tags, ...memory.tags])].slice(0, 8),
        updatedAt: Date.now(),
      };
      await writeMemory(next);
      return next;
    } catch {
      return memory;
    }
  }

  async function analyse(id: string) {
    let current = get().memories.find((m) => m.id === id);
    if (!current || current.deletedAt) return;
    current = await attachLink(current);
    const prefs = get().prefs;
    if (!prefs.memoryAssist) {
      await finishLocal(current, Boolean(localAnalyse({ text: current.body, kind: current.kind }).collection));
      return;
    }
    if (!prefs.cloudConsent) {
      set({ consentId: id });
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      await writeMemory({
        ...current,
        status: "waiting",
        nextRetryAt: Date.now() + 4000,
        statusError: "Waiting for connection",
        updatedAt: Date.now(),
      });
      return;
    }
    await writeMemory({ ...current, status: "analysing", statusError: "", updatedAt: Date.now() });
    let grok = get().grok;
    if (!get().ready) grok = false;
    try {
      const status = await aiStatus();
      grok = status.grok;
      set({ grok });
    } catch {
      grok = false;
      set({ grok: false });
    }
    const chain = providerChain(
      prefs.primaryProvider,
      prefs.fallback,
      grok,
      Boolean(get().secrets.gemini),
      Boolean(get().secrets.nvidia),
    ).filter((item): item is "grok" | "gemini" | "nvidia" => item !== "local");
    if (!chain.length) {
      await finishLocal(
        get().memories.find((m) => m.id === id) ?? current,
        Boolean(localAnalyse({ text: current.body, kind: current.kind }).collection),
      );
      return;
    }
    const preview =
      prefs.sendImagePreviews && (current.kind === "image" || current.kind === "camera" || current.thumbId)
        ? await imagePreview(current.thumbId ?? current.attachments.find((a) => a.mime.startsWith("image/"))?.id ?? null)
        : null;
    let lastError = "Analysis failed.";
    let transient = false;
    for (const provider of chain) {
      const result: AiResult = await runAi({
        data: {
          task: "analyse",
          provider,
          text: [current.body, current.ocr].filter(Boolean).join("\n").slice(0, 12000),
          kind: current.kind,
          language: prefs.aiLanguage,
          geminiKey: provider === "gemini" ? get().secrets.gemini : "",
          nvidiaKey: provider === "nvidia" ? get().secrets.nvidia : "",
          geminiModel: prefs.geminiModel,
          nvidiaModel: prefs.nvidiaModel,
          imageBase64: preview?.base64 ?? "",
          imageMime: preview?.mime ?? "",
          question: "",
          memories: [],
        },
      });
      if (result.usage) {
        const prefsNext = {
          ...get().prefs,
          lastUsage: { ...result.usage, at: Date.now() },
          lastAiError: result.ok ? "" : result.error,
        };
        await savePrefs(prefsNext);
        set({ prefs: prefsNext });
      }
      if (!result.ok) {
        lastError = result.error || lastError;
        transient = result.transient;
        const prefsNext = { ...get().prefs, lastAiError: lastError };
        await savePrefs(prefsNext);
        set({ prefs: prefsNext });
        continue;
      }
      const parsed = parseModelJson(result.text);
      if (!parsed) {
        lastError = "The AI reply could not be read.";
        transient = false;
        continue;
      }
      const fresh = get().memories.find((m) => m.id === id) ?? current;
      const cover = fresh.thumbId ? fresh.id : null;
      const collectionId = parsed.collection ? await ensureCollection(parsed.collection, true, cover) : null;
      const collectionIds =
        collectionId && !fresh.collectionIds.includes(collectionId)
          ? [...fresh.collectionIds, collectionId]
          : fresh.collectionIds;
      const next: Memory = {
        ...fresh,
        title: isGenericTitle(parsed.title) && !isGenericTitle(fresh.title) ? fresh.title : parsed.title,
        summary:
          isGenericSummary(parsed.summary) && !isGenericSummary(fresh.summary) ? fresh.summary : parsed.summary || fresh.summary,
        tags: [...new Set([...(parsed.tags.length ? parsed.tags : []), ...fresh.tags])].slice(0, 8),
        language: parsed.language || fresh.language,
        ocr: parsed.ocr || fresh.ocr,
        collectionIds,
        provider: result.provider,
        status: "completed",
        statusError: "",
        attempts: 0,
        nextRetryAt: null,
        updatedAt: Date.now(),
      };
      next.embedding = embed(
        [next.title, next.summary, next.body, next.ocr, next.tags.join(" ")].join("\n"),
      );
      next.embedModel = EMBED_MODEL;
      await writeMemory(next);
      return;
    }
    const fresh = get().memories.find((m) => m.id === id) ?? current;
    const attempts = fresh.attempts + 1;
    if (transient && attempts <= BACKOFF.length) {
      await writeMemory({
        ...fresh,
        status: "retry",
        attempts,
        nextRetryAt: Date.now() + (BACKOFF[attempts - 1] ?? 120000),
        statusError: lastError,
        updatedAt: Date.now(),
      });
      return;
    }
    await writeMemory({
      ...fresh,
      status: "failed",
      attempts,
      nextRetryAt: null,
      statusError: lastError,
      updatedAt: Date.now(),
    });
  }

  async function pump() {
    if (pumping) return;
    pumping = true;
    try {
      const now = Date.now();
      const due = get()
        .memories.filter(
          (m) =>
            !m.deletedAt &&
            (m.status === "waiting" || m.status === "retry") &&
            (m.nextRetryAt ?? 0) <= now,
        )
        .slice(0, 2);
      for (const memory of due) await analyse(memory.id);
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        for (const memory of get().memories) {
          if (
            !memory.deletedAt &&
            memory.reminderAt &&
            memory.reminderAt <= now &&
            !memory.reminderSeen &&
            !memory.reminderNotified &&
            document.hidden
          ) {
            new Notification(memory.title || "Memory", { body: memory.summary || "Reminder" });
            await writeMemory({ ...memory, reminderNotified: true });
          }
        }
      }
    } finally {
      pumping = false;
    }
  }

  return {
    ready: false,
    memories: [],
    collections: [],
    chats: [],
    prefs: defaultPrefs,
    secrets: { gemini: "", nvidia: "" },
    grok: false,
    unlocked: true,
    toast: "",
    consentId: null,
    searches: [],
    flash: (message) => {
      set({ toast: message });
      window.setTimeout(() => {
        if (get().toast === message) set({ toast: "" });
      }, 2600);
    },
    hydrate: async () => {
      if (booted) return;
      booted = true;
      try {
        const [memories, collections, chats, prefs, secrets, searches] = await Promise.all([
          db.memories(),
          db.collections(),
          db.chats(),
          loadPrefs(),
          loadSecrets(),
          db.meta<string[]>("searches"),
        ]);
        const now = Date.now();
        const kept: Memory[] = [];
        const prefsLive = {
          ...prefs,
          geminiModel: /gemini-(1\.|2\.)/.test(prefs.geminiModel) ? "gemini-3.5-flash-lite" : prefs.geminiModel,
          nvidiaModel: /llama-3|nemotron-nano|nv-embed/.test(prefs.nvidiaModel)
            ? "nvidia/nemotron-3-super-120b-a12b"
            : prefs.nvidiaModel,
        };
        if (prefsLive.geminiModel !== prefs.geminiModel || prefsLive.nvidiaModel !== prefs.nvidiaModel) {
          await savePrefs(prefsLive);
        }
        for (const memory of memories) {
          if (memory.deletedAt && prefsLive.recycleBin && isRecycleExpired(memory.deletedAt, now)) {
            for (const attachment of memory.attachments) await db.deleteBlob(attachment.id);
            await db.deleteMemory(memory.id);
            continue;
          }
          kept.push(memory);
        }
        document.documentElement.dataset.theme = prefsLive.theme;
        set({
          ready: true,
          memories: kept.sort((a, b) => b.createdAt - a.createdAt),
          collections: collections.sort((a, b) => b.createdAt - a.createdAt),
          chats: chats.sort((a, b) => a.createdAt - b.createdAt),
          prefs: prefsLive,
          secrets,
          searches: searches ?? [],
          unlocked: !prefsLive.pinHash,
        });
        window.setInterval(() => void pump(), 8000);
        window.addEventListener("online", () => void pump());
        for (const memory of kept) {
          if (!memory.deletedAt && isGenericTitle(memory.title) && firstUrl(`${memory.body}\n${memory.sourceUrl}`)) {
            void analyse(memory.id);
          }
        }
      } catch {
        booted = false;
        set({ ready: true });
      }
    },
    setPref: async (patch) => {
      const prefs = { ...get().prefs, ...patch };
      await savePrefs(prefs);
      if (patch.theme) document.documentElement.dataset.theme = prefs.theme;
      set({ prefs });
    },
    setSecret: async (which, value) => {
      await saveSecret(which, value.trim());
      set({ secrets: { ...get().secrets, [which]: value.trim() } });
    },
    capture: async (input) => {
      const now = Date.now();
      const files = input.files ?? [];
      const extraText = (
        await Promise.all(files.map(async (item) => readFileText(item.file)))
      )
        .filter(Boolean)
        .join("\n");
      const body = [input.body?.trim() ?? "", extraText].filter(Boolean).join("\n\n").slice(0, 20000);
      const filename = files[0]?.file.name ?? "";
      const local = localAnalyse({ text: body, kind: input.kind, filename });
      const tags = [...new Set([...(input.tags ?? []), ...local.tags])].slice(0, 8);
      const attachments: Memory["attachments"] = [];
      let thumbId: string | null = null;
      for (const item of files) {
        const id = crypto.randomUUID();
        await db.putBlob(id, item.file);
        attachments.push({
          id,
          name: item.file.name || "file",
          mime: item.file.type || "application/octet-stream",
          size: item.file.size,
          role: item.role,
        });
        if (item.file.type.startsWith("image/") && item.role === "original") {
          const thumb = crypto.randomUUID();
          await db.putBlob(thumb, await makeThumb(item.file));
          attachments.push({
            id: thumb,
            name: "thumb.jpg",
            mime: "image/jpeg",
            size: 0,
            role: "thumb",
          });
          thumbId = thumb;
        }
      }
      const hash = await sha256([
        input.kind,
        body,
        filename,
        String(files[0]?.file.size ?? 0),
        String(input.createdAt ?? now),
      ]);
      if (!input.editingId) {
        const dup = get().memories.find((m) => !m.deletedAt && m.contentHash === hash);
        if (dup && body) {
          get().flash("Already saved");
          return dup.id;
        }
      }
      if (input.editingId) {
        const existing = get().memories.find((m) => m.id === input.editingId);
        if (!existing) return null;
        const edited: Memory = {
          ...existing,
          body,
          updatedAt: now,
          status: "pending",
          statusError: "",
          attachments: attachments.length ? attachments : existing.attachments,
          thumbId: thumbId ?? existing.thumbId,
          contentHash: hash,
          title: existing.title || local.title,
          tags,
        };
        await writeMemory(edited);
        void analyse(edited.id);
        return edited.id;
      }
      const base: Memory = {
            id: crypto.randomUUID(),
            kind: input.kind,
            title: local.title,
            body,
            summary: local.summary,
            tags,
            language: local.language,
            ocr: "",
            collectionIds: [],
            sourceApp: input.sourceApp ?? "",
            sourceUrl: input.sourceUrl ?? "",
            createdAt: input.createdAt ?? now,
            updatedAt: now,
            deletedAt: null,
            status: "pending",
            statusError: "",
            attempts: 0,
            nextRetryAt: null,
            attachments,
            thumbId,
            embedding: embed([local.title, local.summary, body].join("\n")),
            embedModel: EMBED_MODEL,
            contentHash: hash,
            reminderAt: null,
            reminderSeen: false,
            reminderNotified: false,
            provider: "",
      };
      await writeMemory(base);
      if (local.collection && !get().prefs.cloudConsent) {
        const cover = base.thumbId ? base.id : null;
        const collectionId = await ensureCollection(local.collection, true, cover);
        if (collectionId && !base.collectionIds.includes(collectionId)) {
          await writeMemory({ ...base, collectionIds: [...base.collectionIds, collectionId] });
        }
      }
      if (input.collection) {
        const current = get().memories.find((m) => m.id === base.id) ?? base;
        const named = await ensureCollection(input.collection, true, current.thumbId ? current.id : null);
        if (named && !current.collectionIds.includes(named)) {
          await writeMemory({ ...current, collectionIds: [...current.collectionIds, named] });
        }
      }
      void analyse(base.id);
      return base.id;
    },
    reanalyse: async (id) => {
      const memory = get().memories.find((m) => m.id === id);
      if (!memory) return;
      await writeMemory({ ...memory, attempts: 0, status: "pending", statusError: "", nextRetryAt: null });
      await analyse(id);
    },
    allowCloud: async (allow) => {
      const id = get().consentId;
      set({ consentId: null });
      if (!id) return;
      if (!allow) {
        await get().setPref({ cloudConsent: false });
        const memory = get().memories.find((m) => m.id === id);
        if (memory) {
          await finishLocal(memory, Boolean(localAnalyse({ text: memory.body, kind: memory.kind }).collection));
        }
        return;
      }
      await get().setPref({ cloudConsent: true, memoryAssist: true });
      await analyse(id);
    },
    dismissConsent: async () => {
      await get().allowCloud(false);
    },
    softDelete: async (ids) => {
      const recycle = get().prefs.recycleBin;
      for (const id of ids) {
        const memory = get().memories.find((m) => m.id === id);
        if (!memory) continue;
        if (!recycle) {
          for (const attachment of memory.attachments) await db.deleteBlob(attachment.id);
          await db.deleteMemory(id);
          set({ memories: get().memories.filter((m) => m.id !== id) });
        } else {
          await writeMemory({ ...memory, deletedAt: Date.now(), updatedAt: Date.now() });
        }
      }
      get().flash(recycle ? "Moved to Recycle bin" : "Deleted");
    },
    restore: async (ids) => {
      for (const id of ids) {
        const memory = get().memories.find((m) => m.id === id);
        if (!memory) continue;
        await writeMemory({ ...memory, deletedAt: null, updatedAt: Date.now() });
      }
      get().flash("Restored");
    },
    purge: async (ids) => {
      for (const id of ids) {
        const memory = get().memories.find((m) => m.id === id);
        if (!memory) continue;
        for (const attachment of memory.attachments) await db.deleteBlob(attachment.id);
        await db.deleteMemory(id);
      }
      set({ memories: get().memories.filter((m) => !ids.includes(m.id)) });
    },
    emptyRecycle: async () => {
      const ids = get()
        .memories.filter((m) => m.deletedAt)
        .map((m) => m.id);
      await get().purge(ids);
      get().flash("Recycle bin emptied");
    },
    setReminder: async (id, when) => {
      const memory = get().memories.find((m) => m.id === id);
      if (!memory) return;
      await writeMemory({
        ...memory,
        reminderAt: when,
        reminderSeen: false,
        reminderNotified: false,
        updatedAt: Date.now(),
      });
      if (when && typeof Notification !== "undefined" && Notification.permission === "default") {
        void Notification.requestPermission();
      }
    },
    dismissReminder: async (id) => {
      const memory = get().memories.find((m) => m.id === id);
      if (!memory) return;
      await writeMemory({ ...memory, reminderSeen: true });
    },
    createCollection: async (name) => {
      const clean = name.trim();
      if (!clean) return null;
      if (get().collections.some((c) => sameName(c.name, clean))) {
        get().flash("That collection already exists");
        return get().collections.find((c) => sameName(c.name, clean))?.id ?? null;
      }
      const created: Collection = {
        id: crypto.randomUUID(),
        name: clean,
        createdAt: Date.now(),
        aiGenerated: false,
        coverMemoryId: null,
      };
      await db.putCollection(created);
      set({ collections: [created, ...get().collections] });
      return created.id;
    },
    renameCollection: async (id, name) => {
      const clean = name.trim();
      const current = get().collections.find((c) => c.id === id);
      if (!current || !clean) return;
      if (get().collections.some((c) => c.id !== id && sameName(c.name, clean))) {
        get().flash("That collection already exists");
        return;
      }
      const next = { ...current, name: clean };
      await db.putCollection(next);
      set({ collections: upsert(get().collections, next) });
    },
    deleteCollection: async (id) => {
      await db.deleteCollection(id);
      const memories = get().memories.map((m) =>
        m.collectionIds.includes(id)
          ? { ...m, collectionIds: m.collectionIds.filter((item) => item !== id) }
          : m,
      );
      for (const memory of memories) {
        if (get().memories.find((m) => m.id === memory.id)?.collectionIds.includes(id)) {
          await db.putMemory(memory);
        }
      }
      set({
        collections: get().collections.filter((c) => c.id !== id),
        memories,
      });
    },
    mergeCollections: async (fromId, intoId) => {
      if (fromId === intoId) return;
      const into = get().collections.find((c) => c.id === intoId);
      if (!into) return;
      for (const memory of get().memories) {
        if (!memory.collectionIds.includes(fromId)) continue;
        const collectionIds = memory.collectionIds.filter((id) => id !== fromId);
        if (!collectionIds.includes(intoId)) collectionIds.push(intoId);
        await writeMemory({ ...memory, collectionIds, updatedAt: Date.now() });
      }
      await get().deleteCollection(fromId);
      get().flash(`Merged into ${into.name}`);
    },
    toggleCollection: async (memoryId, collectionId) => {
      const memory = get().memories.find((m) => m.id === memoryId);
      if (!memory) return;
      const has = memory.collectionIds.includes(collectionId);
      const collectionIds = has
        ? memory.collectionIds.filter((id) => id !== collectionId)
        : [...memory.collectionIds, collectionId];
      await writeMemory({ ...memory, collectionIds, updatedAt: Date.now() });
      if (!has) {
        const collection = get().collections.find((c) => c.id === collectionId);
        if (collection && !collection.coverMemoryId && memory.thumbId) {
          const next = { ...collection, coverMemoryId: memory.id };
          await db.putCollection(next);
          set({ collections: upsert(get().collections, next) });
        }
      }
    },
    ask: async (question, memoryIds) => {
      const prefs = get().prefs;
      const picked = get()
        .memories.filter((m) => memoryIds.includes(m.id))
        .slice(0, 6);
      const user: ChatMessage = {
        id: crypto.randomUUID(),
        role: "user",
        content: question,
        memoryIds,
        createdAt: Date.now(),
      };
      await db.putChat(user);
      set({ chats: [...get().chats, user] });
      if (!prefs.cloudConsent) {
        const note: ChatMessage = {
          id: crypto.randomUUID(),
          role: "assistant",
          content: "Cloud AI is off. Matching memories are listed below. Allow cloud processing in settings to ask a question.",
          memoryIds,
          createdAt: Date.now(),
        };
        await db.putChat(note);
        set({ chats: [...get().chats, note] });
        return;
      }
      let grok = get().grok;
      try {
        grok = (await aiStatus()).grok;
        set({ grok });
      } catch {
        grok = false;
      }
      const chain = providerChain(
        prefs.primaryProvider,
        prefs.fallback,
        grok,
        Boolean(get().secrets.gemini),
        Boolean(get().secrets.nvidia),
      ).filter((item): item is "grok" | "gemini" | "nvidia" => item !== "local");
      let answer = "";
      let provider = "local";
      for (const item of chain) {
        const result = await runAi({
          data: {
            task: "chat",
            provider: item,
            text: "",
            kind: "chat",
            language: prefs.aiLanguage,
            geminiKey: item === "gemini" ? get().secrets.gemini : "",
            nvidiaKey: item === "nvidia" ? get().secrets.nvidia : "",
            geminiModel: prefs.geminiModel,
            nvidiaModel: prefs.nvidiaModel,
            imageBase64: "",
            imageMime: "",
            question,
            memories: picked.map((m) => ({
              id: m.id,
              title: m.title,
              summary: m.summary,
              body: m.body.slice(0, 700),
              when: formatWhen(m.createdAt),
            })),
          },
        });
        if (result.usage) {
          const prefsNext = { ...get().prefs, lastUsage: { ...result.usage, at: Date.now() }, lastAiError: "" };
          await savePrefs(prefsNext);
          set({ prefs: prefsNext });
        }
        if (result.ok && result.text.trim()) {
          answer = result.text.trim();
          provider = result.provider;
          break;
        }
        const prefsNext = { ...get().prefs, lastAiError: result.error };
        await savePrefs(prefsNext);
        set({ prefs: prefsNext });
      }
      if (!answer) {
        answer = picked.length
          ? "I couldn't reach an AI provider. The memories below matched your search on this device."
          : "I couldn't find a saved memory that answers that.";
      }
      const assistant: ChatMessage = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: answer,
        memoryIds: picked.map((m) => m.id),
        createdAt: Date.now(),
      };
      await db.putChat(assistant);
      set({ chats: [...get().chats, assistant] });
      void provider;
    },
    clearChats: async () => {
      await db.clearChats();
      set({ chats: [] });
    },
    rememberSearch: async (query) => {
      const clean = query.trim();
      if (!clean) return;
      const searches = [clean, ...get().searches.filter((item) => item !== clean)].slice(0, 12);
      await db.setMeta("searches", searches);
      set({ searches });
    },
    testProvider: async (provider) => {
      const prefs = get().prefs;
      const result = await runAi({
        data: {
          task: "ping",
          provider,
          text: "",
          kind: "ping",
          language: "en",
          geminiKey: provider === "gemini" ? get().secrets.gemini : "",
          nvidiaKey: provider === "nvidia" ? get().secrets.nvidia : "",
          geminiModel: prefs.geminiModel,
          nvidiaModel: prefs.nvidiaModel,
          imageBase64: "",
          imageMime: "",
          question: "",
          memories: [],
        },
      });
      const prefsNext = { ...get().prefs, lastAiError: result.ok ? "" : result.error };
      if (result.usage) prefsNext.lastUsage = { ...result.usage, at: Date.now() };
      await savePrefs(prefsNext);
      set({ prefs: prefsNext });
      return result.ok ? "Connected" : result.error;
    },
    exportBackup: async (passphrase) => {
      if (passphrase.trim().length < 4) {
        get().flash("Use a passphrase of at least 4 characters");
        return;
      }
      const blobs = await db.allBlobs();
      const data = {
        memories: get().memories,
        collections: get().collections,
        chats: get().chats,
        blobs: await Promise.all(
          blobs.map(async (blob) => ({
            id: blob.id,
            mime: blob.data.type || "application/octet-stream",
            base64: await blobToBase64(blob.data),
          })),
        ),
      };
      const json = JSON.stringify(data);
      const checksum = await sha256([json]);
      const payload = JSON.stringify({ v: 1, checksum, data });
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const baseKey = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(passphrase),
        "PBKDF2",
        false,
        ["deriveKey"],
      );
      const key = await crypto.subtle.deriveKey(
        { name: "PBKDF2", salt: salt as BufferSource, iterations: 150000, hash: "SHA-256" },
        baseKey,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt"],
      );
      const cipher = new Uint8Array(
        await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, new TextEncoder().encode(payload)),
      );
      const out = new Uint8Array(4 + salt.length + iv.length + cipher.length);
      out.set(new TextEncoder().encode("MIA1"), 0);
      out.set(salt, 4);
      out.set(iv, 20);
      out.set(cipher, 32);
      const file = new Blob([out], { type: "application/octet-stream" });
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = `memory-ai-${new Date().toISOString().slice(0, 10)}.mia`;
      link.click();
      URL.revokeObjectURL(url);
      get().flash("Encrypted backup downloaded");
    },
    importBackup: async (file, passphrase) => {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const magic = new TextDecoder().decode(bytes.slice(0, 4));
        if (magic !== "MIA1") return "This file is not a Memory backup.";
        const salt = bytes.slice(4, 20);
        const iv = bytes.slice(20, 32);
        const cipher = bytes.slice(32);
        const baseKey = await crypto.subtle.importKey(
          "raw",
          new TextEncoder().encode(passphrase),
          "PBKDF2",
          false,
          ["deriveKey"],
        );
        const key = await crypto.subtle.deriveKey(
          { name: "PBKDF2", salt: salt as BufferSource, iterations: 150000, hash: "SHA-256" },
          baseKey,
          { name: "AES-GCM", length: 256 },
          false,
          ["decrypt"],
        );
        const plain = await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: iv as BufferSource },
          key,
          cipher as BufferSource,
        );
        const wrapped = JSON.parse(new TextDecoder().decode(plain)) as {
          v: number;
          checksum: string;
          data: {
            memories: Memory[];
            collections: Collection[];
            chats: ChatMessage[];
            blobs: { id: string; mime: string; base64: string }[];
          };
        };
        if (wrapped.v !== 1) return "This backup version is not supported.";
        const checksum = await sha256([JSON.stringify(wrapped.data)]);
        if (checksum !== wrapped.checksum) return "Backup integrity check failed.";
        let added = 0;
        let skipped = 0;
        for (const blob of wrapped.data.blobs ?? []) {
          const raw = b64ToBytes(blob.base64);
          const copy = new Uint8Array(raw.byteLength);
          copy.set(raw);
          await db.putBlob(blob.id, new Blob([copy], { type: blob.mime }));
        }
        for (const collection of wrapped.data.collections ?? []) {
          if (!get().collections.some((c) => c.id === collection.id || sameName(c.name, collection.name))) {
            await db.putCollection(collection);
            set({ collections: upsert(get().collections, collection) });
          }
        }
        for (const memory of wrapped.data.memories ?? []) {
          const dup = get().memories.some(
            (m) => m.id === memory.id || (m.contentHash && m.contentHash === memory.contentHash),
          );
          if (dup) {
            skipped += 1;
            continue;
          }
          await db.putMemory(memory);
          set({ memories: upsert(get().memories, memory) });
          added += 1;
        }
        for (const chat of wrapped.data.chats ?? []) {
          if (!get().chats.some((c) => c.id === chat.id)) {
            await db.putChat(chat);
            set({ chats: [...get().chats, chat] });
          }
        }
        return `Restored ${added} memories. Skipped ${skipped} duplicates.`;
      } catch {
        return "Could not restore. Check the passphrase and try again.";
      }
    },
    wipe: async () => {
      await db.clearAll();
      dropBlobUrls();
      booted = false;
      set({
        memories: [],
        collections: [],
        chats: [],
        secrets: { gemini: "", nvidia: "" },
        prefs: defaultPrefs,
        searches: [],
        consentId: null,
        unlocked: true,
      });
      document.documentElement.dataset.theme = "dark";
      get().flash("All local data deleted");
    },
    setPin: async (pin) => {
      if (pin.length < 4) {
        get().flash("Use at least 4 digits");
        return;
      }
      const hashed = await hashPin(pin);
      await get().setPref({ pinSalt: hashed.salt, pinHash: hashed.hash });
      get().flash("App lock on");
    },
    clearPin: async (pin) => {
      const prefs = get().prefs;
      if (!prefs.pinHash || !prefs.pinSalt) return true;
      const hashed = await hashPin(pin, prefs.pinSalt);
      if (hashed.hash !== prefs.pinHash) return false;
      await get().setPref({ pinHash: null, pinSalt: null });
      return true;
    },
    unlock: async (pin) => {
      const prefs = get().prefs;
      if (!prefs.pinHash || !prefs.pinSalt) {
        set({ unlocked: true });
        return true;
      }
      const hashed = await hashPin(pin, prefs.pinSalt);
      const ok = hashed.hash === prefs.pinHash;
      if (ok) set({ unlocked: true });
      return ok;
    },
    lock: () => {
      if (get().prefs.pinHash) set({ unlocked: false });
    },
    kick: () => {
      void pump();
    },
  };
});

export function tokenHint(memory: Memory | undefined): string {
  if (!memory) return "";
  return `About ${estimateTokens([memory.title, memory.body, memory.ocr].join(" "))} tokens if sent for analysis.`;
}

export { blobUrl };
