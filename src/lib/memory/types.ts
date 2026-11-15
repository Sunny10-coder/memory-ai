export type MemoryKind = "text" | "voice" | "image" | "camera" | "share" | "file";

export type MemoryStatus =
  | "pending"
  | "analysing"
  | "completed"
  | "failed"
  | "waiting"
  | "retry";

export type AttachmentRole = "original" | "thumb" | "audio" | "file";

export type Attachment = {
  id: string;
  name: string;
  mime: string;
  size: number;
  role: AttachmentRole;
};

export type Memory = {
  id: string;
  kind: MemoryKind;
  title: string;
  body: string;
  summary: string;
  tags: string[];
  language: string;
  ocr: string;
  collectionIds: string[];
  sourceApp: string;
  sourceUrl: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  status: MemoryStatus;
  statusError: string;
  attempts: number;
  nextRetryAt: number | null;
  attachments: Attachment[];
  thumbId: string | null;
  embedding: number[];
  embedModel: string;
  contentHash: string;
  reminderAt: number | null;
  reminderSeen: boolean;
  reminderNotified: boolean;
  provider: string;
};

export type Collection = {
  id: string;
  name: string;
  createdAt: number;
  aiGenerated: boolean;
  coverMemoryId: string | null;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  memoryIds: string[];
  createdAt: number;
};

export type ThemeMode = "dark" | "light";
export type ProviderId = "grok" | "gemini" | "nvidia" | "local";
export type AiLanguage = "match" | "en" | "ml" | "hi" | "ta" | "ar";

export type Prefs = {
  theme: ThemeMode;
  memoryAssist: boolean;
  aiLanguage: AiLanguage;
  swipeToSave: boolean;
  voiceShortcut: boolean;
  recycleBin: boolean;
  primaryProvider: ProviderId;
  fallback: boolean;
  cloudConsent: boolean;
  sendImagePreviews: boolean;
  geminiModel: string;
  nvidiaModel: string;
  sort: "newest" | "oldest";
  pinSalt: string | null;
  pinHash: string | null;
  lastAiError: string;
  lastUsage: { prompt: number; completion: number; at: number } | null;
};

export const defaultPrefs: Prefs = {
  theme: "dark",
  memoryAssist: true,
  aiLanguage: "match",
  swipeToSave: false,
  voiceShortcut: true,
  recycleBin: true,
  primaryProvider: "grok",
  fallback: true,
  cloudConsent: false,
  sendImagePreviews: true,
  geminiModel: "gemini-3.5-flash-lite",
  nvidiaModel: "nvidia/nemotron-3-super-120b-a12b",
  sort: "newest",
  pinSalt: null,
  pinHash: null,
  lastAiError: "",
  lastUsage: null,
};

export type Analysis = {
  title: string;
  summary: string;
  tags: string[];
  language: string;
  collection: string;
  ocr: string;
};
