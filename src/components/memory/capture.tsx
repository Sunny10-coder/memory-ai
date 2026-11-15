import { useEffect, useRef, useState } from "react";
import { firstUrl, classifySaved, languageName, speechCode } from "@/lib/memory/logic";
import { useMemory } from "@/lib/memory/store";
import type { AiLanguage } from "@/lib/memory/types";
import { Screen } from "./bits";
import { useNav } from "./nav";

const LANGS: AiLanguage[] = ["en", "ml", "hi", "ta", "ar"];
const SOURCES = ["Instagram", "WhatsApp", "Telegram", "Samsung Gallery", "Chrome", "YouTube", "Files"];

type SpeechRec = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};

type SpeechResultEvent = {
  results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }>;
};

function speechCtor(): (new () => SpeechRec) | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRec;
    webkitSpeechRecognition?: new () => SpeechRec;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function TextCapture({ id }: { id?: string }) {
  const capture = useMemory((s) => s.capture);
  const existing = useMemory((s) => s.memories.find((m) => m.id === id));
  const [body, setBody] = useState(existing?.body ?? "");
  const [note, setNote] = useState(existing ? "" : "Draft saved");
  const [files, setFiles] = useState<File[]>([]);

  useEffect(() => {
    const saved = window.localStorage.getItem("memory-ai-draft");
    if (!id && saved) setBody(saved);
  }, [id]);

  useEffect(() => {
    if (id) return;
    const timer = window.setTimeout(() => {
      window.localStorage.setItem("memory-ai-draft", body);
      setNote(body.trim() ? "Draft saved" : "");
    }, 400);
    return () => window.clearTimeout(timer);
  }, [body, id]);

  return (
    <Screen title={id ? "Edit" : "Text"} plain>
      <div className="stack">
        <textarea
          className="area"
          value={body}
          placeholder="Write a memory"
          onChange={(event) => setBody(event.target.value)}
        />
        <p className="fine">{note}</p>
        <label className="row group">
          Attach files or images
          <input
            hidden
            type="file"
            multiple
            onChange={(event) => setFiles([...(event.target.files ?? [])])}
          />
        </label>
        {files.length ? <p className="fine">{files.map((file) => file.name).join(", ")}</p> : null}
        <SaveButton
          label="Save"
          disabled={!body.trim() && files.length === 0}
          onSave={async () => {
            await capture({
              kind: files.some((file) => file.type.startsWith("image/")) && !body.trim() ? "image" : "text",
              body,
              editingId: id,
              files: files.map((file) => ({
                file,
                role: file.type.startsWith("image/") ? "original" : "file",
              })),
            });
            if (!id) window.localStorage.removeItem("memory-ai-draft");
          }}
        />
      </div>
    </Screen>
  );
}

export function VoiceCapture() {
  const capture = useMemory((s) => s.capture);
  const aiLanguage = useMemory((s) => s.prefs.aiLanguage);
  const [lang, setLang] = useState<AiLanguage>(aiLanguage === "match" ? "en" : aiLanguage);
  const [state, setState] = useState<"idle" | "recording" | "paused" | "stopped">("idle");
  const [ms, setMs] = useState(0);
  const [transcript, setTranscript] = useState("");
  const chunks = useRef<Blob[]>([]);
  const rec = useRef<MediaRecorder | null>(null);
  const speech = useRef<SpeechRec | null>(null);
  const tick = useRef<number | null>(null);
  const started = useRef(0);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => () => {
    rec.current?.stop();
    speech.current?.stop();
    if (tick.current) window.clearInterval(tick.current);
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  function clock(running: boolean) {
    if (tick.current) window.clearInterval(tick.current);
    if (!running) return;
    tick.current = window.setInterval(() => setMs(Date.now() - started.current), 200);
  }

  async function start() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const recorder = new MediaRecorder(stream);
    chunks.current = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.current.push(event.data);
    };
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      const next = new Blob(chunks.current, { type: recorder.mimeType || "audio/webm" });
      setBlob(next);
      setUrl(URL.createObjectURL(next));
      setState("stopped");
      clock(false);
    };
    rec.current = recorder;
    recorder.start();
    started.current = Date.now() - ms;
    setState("recording");
    clock(true);
    const Ctor = speechCtor();
    if (Ctor) {
      const recognition = new Ctor();
      recognition.lang = speechCode(lang);
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.onresult = (event) => {
        let text = "";
        for (let i = 0; i < event.results.length; i++) text += event.results[i]?.[0]?.transcript ?? "";
        setTranscript(text.trim());
      };
      recognition.onerror = () => undefined;
      try {
        recognition.start();
        speech.current = recognition;
      } catch {
        speech.current = null;
      }
    }
  }

  function pause() {
    if (rec.current?.state === "recording") {
      rec.current.pause();
      setState("paused");
      clock(false);
      speech.current?.stop();
    }
  }

  function resume() {
    if (rec.current?.state === "paused") {
      rec.current.resume();
      started.current = Date.now() - ms;
      setState("recording");
      clock(true);
    }
  }

  return (
    <Screen title="Voice note" plain>
      <div className="stack">
        <div className="lang-row">
          {LANGS.map((code) => (
            <button key={code} className={lang === code ? "chip on" : "chip"} onClick={() => setLang(code)}>
              {languageName(code)}
            </button>
          ))}
        </div>
        <div className="timer">{formatMs(ms)}</div>
        <div style={{ display: "flex", justifyContent: "center", gap: 12 }}>
          {state === "recording" ? <i className="rec-dot" /> : null}
          {state === "idle" || state === "stopped" ? (
            <button className="cta" style={{ marginTop: 0, maxWidth: 220 }} onClick={() => void start()}>
              {state === "stopped" ? "Record again" : "Record"}
            </button>
          ) : null}
          {state === "recording" ? (
            <button className="text-btn" onClick={pause}>
              Pause
            </button>
          ) : null}
          {state === "paused" ? (
            <button className="text-btn" onClick={resume}>
              Resume
            </button>
          ) : null}
          {state === "recording" || state === "paused" ? (
            <button className="text-btn" onClick={() => rec.current?.stop()}>
              Stop
            </button>
          ) : null}
        </div>
        {url ? <audio controls src={url} style={{ width: "100%" }} /> : null}
        <textarea
          className="area"
          value={transcript}
          placeholder="Transcript appears here. You can edit it."
          onChange={(event) => setTranscript(event.target.value)}
        />
        <SaveButton
          label="Save"
          disabled={!blob && !transcript.trim()}
          onSave={async () => {
            const file = new File([blob ?? new Blob()], "voice-note.webm", {
              type: blob?.type || "audio/webm",
            });
            await capture({
              kind: "voice",
              body: transcript,
              files: blob ? [{ file, role: "audio" }] : [],
            });
          }}
        />
      </div>
    </Screen>
  );
}

export function ImageCapture() {
  const capture = useMemory((s) => s.capture);
  const [files, setFiles] = useState<File[]>([]);
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => () => urls.forEach((url) => URL.revokeObjectURL(url)), [urls]);
  return (
    <Screen title="Image" plain>
      <div className="stack">
        <label className="cta" style={{ display: "grid", placeItems: "center" }}>
          Choose images
          <input
            hidden
            type="file"
            accept="image/*"
            multiple
            onChange={(event) => {
              const next = [...(event.target.files ?? [])];
              setFiles(next);
              setUrls(next.map((file) => URL.createObjectURL(file)));
            }}
          />
        </label>
        <div className="hscroll">
          {urls.map((url) => (
            <img key={url} src={url} alt="" style={{ width: 120, height: 150, objectFit: "cover", borderRadius: 16 }} />
          ))}
        </div>
        <SaveButton
          label={files.length > 1 ? `Save ${files.length}` : "Save"}
          disabled={!files.length}
          onSave={async () => {
            for (const file of files) {
              await capture({
                kind: "image",
                body: "",
                createdAt: file.lastModified || Date.now(),
                files: [{ file, role: "original" }],
                sourceApp: "Gallery",
              });
            }
          }}
        />
      </div>
    </Screen>
  );
}

export function CameraCapture() {
  const capture = useMemory((s) => s.capture);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [shot, setShot] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stop = false;
    void navigator.mediaDevices
      .getUserMedia({ video: { facingMode: facing }, audio: false })
      .then((next) => {
        if (stop) {
          next.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = next;
        if (videoRef.current) videoRef.current.srcObject = next;
      })
      .catch(() => undefined);
    return () => {
      stop = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [facing, shot]);

  function take() {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1080;
    canvas.height = video.videoHeight || 1920;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        setShot(blob);
        setPreview(URL.createObjectURL(blob));
      },
      "image/jpeg",
      0.92,
    );
  }

  return (
    <Screen title="Camera" plain>
      <div className="finder">
        {preview ? <img src={preview} alt="Captured" /> : <video ref={videoRef} autoPlay playsInline muted />}
      </div>
      <div className="shutter-row">
        <button className="text-btn" onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))}>
          Flip
        </button>
        {shot ? (
          <button
            className="text-btn"
            onClick={() => {
              setShot(null);
              if (preview) URL.revokeObjectURL(preview);
              setPreview(null);
            }}
          >
            Retake
          </button>
        ) : (
          <button className="shutter" aria-label="Shutter" onClick={take}>
            <i />
          </button>
        )}
        <SaveButton
          label="Save"
          disabled={!shot}
          onSave={async () => {
            if (!shot) return;
            const file = new File([shot], `camera-${Date.now()}.jpg`, { type: "image/jpeg" });
            await capture({ kind: "camera", files: [{ file, role: "original" }], sourceApp: "Camera" });
          }}
        />
      </div>
    </Screen>
  );
}

export function ShareCapture() {
  const capture = useMemory((s) => s.capture);
  const nav = useNav();
  const [body, setBody] = useState("");
  const [source, setSource] = useState("Chrome");
  const [files, setFiles] = useState<File[]>([]);

  async function paste() {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setBody((current) => (current ? `${current}\n${text}` : text));
    } catch {
      useMemory.getState().flash("Clipboard permission is needed to paste");
    }
  }

  return (
    <Screen title="Add from app" plain>
      <div className="stack">
        <div className="lang-row">
          {SOURCES.map((item) => (
            <button key={item} className={source === item ? "chip on" : "chip"} onClick={() => setSource(item)}>
              {item}
            </button>
          ))}
        </div>
        <textarea
          className="area"
          value={body}
          placeholder="Paste a caption, link, or note"
          onChange={(event) => setBody(event.target.value)}
        />
        <div style={{ display: "flex", gap: 8 }}>
          <button className="text-btn" onClick={() => void paste()}>
            Paste
          </button>
          <label className="text-btn">
            Files
            <input
              hidden
              type="file"
              multiple
              accept="image/*,audio/*,.pdf,.txt,.md"
              onChange={(event) => setFiles([...(event.target.files ?? [])])}
            />
          </label>
        </div>
        {files.length ? <p className="fine">{files.map((file) => file.name).join(", ")}</p> : null}
        <SaveButton
          label="Save"
          disabled={!body.trim() && !files.length}
          onSave={async () => {
            const image = files.find((file) => file.type.startsWith("image/"));
            const audio = files.find((file) => file.type.startsWith("audio/"));
            const sorted = classifySaved(body);
            const id = await capture({
              kind: image && !body.trim() ? "image" : audio && !body.trim() ? "voice" : "share",
              body,
              sourceApp: source,
              sourceUrl: firstUrl(body),
              createdAt: files[0]?.lastModified || Date.now(),
              collection: sorted.folder || undefined,
              tags: sorted.tags,
              files: files.map((file) => ({
                file,
                role: file.type.startsWith("audio/") ? "audio" : file.type.startsWith("image/") ? "original" : "file",
              })),
            });
            const collectionId = useMemory.getState().memories.find((m) => m.id === id)?.collectionIds.at(-1);
            if (collectionId) {
              nav.back();
              nav.push({ t: "collection", id: collectionId });
              return "stay";
            }
          }}
        />
      </div>
    </Screen>
  );
}

function SaveButton({
  label,
  disabled,
  onSave,
}: {
  label: string;
  disabled?: boolean;
  onSave: () => Promise<void | "stay">;
}) {
  const { back } = useNav();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="cta"
      style={{ marginTop: 8 }}
      disabled={disabled || busy}
      onClick={() => {
        setBusy(true);
        void onSave()
          .then((result) => {
            if (result !== "stay") back();
          })
          .catch(() => useMemory.getState().flash("Could not save"))
          .finally(() => setBusy(false));
      }}
    >
      {busy ? "Saving" : label}
    </button>
  );
}

function formatMs(ms: number) {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60).toString().padStart(2, "0");
  const s = (total % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}
