import type { ChatMessage, Collection, Memory, Prefs } from "./types.ts";
import { defaultPrefs } from "./types.ts";

const DB_NAME = "memory-ai";
const DB_VERSION = 1;

type MetaRow = { key: string; value: unknown };

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

let opening: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (opening) return opening;
  opening = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("memories")) db.createObjectStore("memories", { keyPath: "id" });
      if (!db.objectStoreNames.contains("blobs")) db.createObjectStore("blobs", { keyPath: "id" });
      if (!db.objectStoreNames.contains("collections")) {
        db.createObjectStore("collections", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("chats")) db.createObjectStore("chats", { keyPath: "id" });
      if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta", { keyPath: "key" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      opening = null;
      reject(req.error);
    };
  });
  return opening;
}

async function txDone(tx: IDBTransaction): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const db = {
  async memories(): Promise<Memory[]> {
    const database = await openDb();
    const tx = database.transaction("memories", "readonly");
    const rows = await request(tx.objectStore("memories").getAll());
    return rows as Memory[];
  },
  async putMemory(memory: Memory): Promise<void> {
    const database = await openDb();
    const tx = database.transaction("memories", "readwrite");
    tx.objectStore("memories").put(memory);
    await txDone(tx);
  },
  async deleteMemory(id: string): Promise<void> {
    const database = await openDb();
    const tx = database.transaction("memories", "readwrite");
    tx.objectStore("memories").delete(id);
    await txDone(tx);
  },
  async collections(): Promise<Collection[]> {
    const database = await openDb();
    const tx = database.transaction("collections", "readonly");
    return (await request(tx.objectStore("collections").getAll())) as Collection[];
  },
  async putCollection(collection: Collection): Promise<void> {
    const database = await openDb();
    const tx = database.transaction("collections", "readwrite");
    tx.objectStore("collections").put(collection);
    await txDone(tx);
  },
  async deleteCollection(id: string): Promise<void> {
    const database = await openDb();
    const tx = database.transaction("collections", "readwrite");
    tx.objectStore("collections").delete(id);
    await txDone(tx);
  },
  async chats(): Promise<ChatMessage[]> {
    const database = await openDb();
    const tx = database.transaction("chats", "readonly");
    return (await request(tx.objectStore("chats").getAll())) as ChatMessage[];
  },
  async putChat(chat: ChatMessage): Promise<void> {
    const database = await openDb();
    const tx = database.transaction("chats", "readwrite");
    tx.objectStore("chats").put(chat);
    await txDone(tx);
  },
  async clearChats(): Promise<void> {
    const database = await openDb();
    const tx = database.transaction("chats", "readwrite");
    tx.objectStore("chats").clear();
    await txDone(tx);
  },
  async putBlob(id: string, data: Blob): Promise<void> {
    const database = await openDb();
    const tx = database.transaction("blobs", "readwrite");
    tx.objectStore("blobs").put({ id, data });
    await txDone(tx);
  },
  async getBlob(id: string): Promise<Blob | null> {
    const database = await openDb();
    const tx = database.transaction("blobs", "readonly");
    const row = (await request(tx.objectStore("blobs").get(id))) as { id: string; data: Blob } | undefined;
    return row?.data ?? null;
  },
  async deleteBlob(id: string): Promise<void> {
    const database = await openDb();
    const tx = database.transaction("blobs", "readwrite");
    tx.objectStore("blobs").delete(id);
    await txDone(tx);
  },
  async allBlobs(): Promise<{ id: string; data: Blob }[]> {
    const database = await openDb();
    const tx = database.transaction("blobs", "readonly");
    return (await request(tx.objectStore("blobs").getAll())) as { id: string; data: Blob }[];
  },
  async meta<T>(key: string): Promise<T | undefined> {
    const database = await openDb();
    const tx = database.transaction("meta", "readonly");
    const row = (await request(tx.objectStore("meta").get(key))) as MetaRow | undefined;
    return row?.value as T | undefined;
  },
  async setMeta(key: string, value: unknown): Promise<void> {
    const database = await openDb();
    const tx = database.transaction("meta", "readwrite");
    tx.objectStore("meta").put({ key, value });
    await txDone(tx);
  },
  async clearAll(): Promise<void> {
    const database = await openDb();
    const tx = database.transaction(
      ["memories", "blobs", "collections", "chats", "meta"],
      "readwrite",
    );
    tx.objectStore("memories").clear();
    tx.objectStore("blobs").clear();
    tx.objectStore("collections").clear();
    tx.objectStore("chats").clear();
    tx.objectStore("meta").clear();
    await txDone(tx);
  },
};

function bytesToB64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function b64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function vaultKey(): Promise<CryptoKey> {
  const existing = await db.meta<CryptoKey>("vaultKey");
  if (existing) return existing;
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
  await db.setMeta("vaultKey", key);
  return key;
}

export async function encryptSecret(plain: string): Promise<{ iv: string; data: string }> {
  const key = await vaultKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(plain),
  );
  return { iv: bytesToB64(iv), data: bytesToB64(new Uint8Array(cipher)) };
}

export async function decryptSecret(payload: { iv: string; data: string } | null): Promise<string> {
  if (!payload?.iv || !payload.data) return "";
  try {
    const key = await vaultKey();
    const iv = b64ToBytes(payload.iv);
    const data = b64ToBytes(payload.data);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as BufferSource },
      key,
      data as BufferSource,
    );
    return new TextDecoder().decode(plain);
  } catch {
    return "";
  }
}

export async function loadPrefs(): Promise<Prefs> {
  const stored = await db.meta<Partial<Prefs>>("prefs");
  return { ...defaultPrefs, ...stored };
}

export async function savePrefs(prefs: Prefs): Promise<void> {
  await db.setMeta("prefs", prefs);
}

export type SecretBlob = { iv: string; data: string } | null;

export async function loadSecrets(): Promise<{ gemini: string; nvidia: string }> {
  const gemini = await db.meta<SecretBlob>("geminiKey");
  const nvidia = await db.meta<SecretBlob>("nvidiaKey");
  return {
    gemini: await decryptSecret(gemini ?? null),
    nvidia: await decryptSecret(nvidia ?? null),
  };
}

export async function saveSecret(which: "gemini" | "nvidia", value: string): Promise<void> {
  const key = which === "gemini" ? "geminiKey" : "nvidiaKey";
  if (!value) {
    await db.setMeta(key, null);
    return;
  }
  await db.setMeta(key, await encryptSecret(value));
}

export async function sha256(parts: BlobPart[]): Promise<string> {
  const buf = await new Blob(parts).arrayBuffer();
  const hash = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function hashPin(pin: string, salt?: string): Promise<{ salt: string; hash: string }> {
  const saltBytes = salt ? b64ToBytes(salt) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: saltBytes as BufferSource, iterations: 120000, hash: "SHA-256" },
    key,
    256,
  );
  return { salt: salt ?? bytesToB64(saltBytes), hash: bytesToB64(new Uint8Array(bits)) };
}

const urls = new Map<string, string>();

export async function blobUrl(id: string): Promise<string | null> {
  const cached = urls.get(id);
  if (cached) return cached;
  const blob = await db.getBlob(id);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  urls.set(id, url);
  return url;
}

export function dropBlobUrls(): void {
  for (const url of urls.values()) URL.revokeObjectURL(url);
  urls.clear();
}
