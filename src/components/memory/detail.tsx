import { useEffect, useState } from "react";
import { formatWhen, relatedMemories, sourceLabel } from "@/lib/memory/logic";
import { blobUrl, tokenHint, useMemory } from "@/lib/memory/store";
import { Screen } from "./bits";
import { useNav } from "./nav";

export function DetailView({ id }: { id: string }) {
  const memory = useMemory((s) => s.memories.find((m) => m.id === id));
  const memories = useMemory((s) => s.memories);
  const collections = useMemory((s) => s.collections);
  const reanalyse = useMemory((s) => s.reanalyse);
  const softDelete = useMemory((s) => s.softDelete);
  const toggleCollection = useMemory((s) => s.toggleCollection);
  const setReminder = useMemory((s) => s.setReminder);
  const createCollection = useMemory((s) => s.createCollection);
  const nav = useNav();
  const [audio, setAudio] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [name, setName] = useState("");
  const related = memory ? relatedMemories(memories, memory) : [];

  useEffect(() => {
    const audioId = memory?.attachments.find((a) => a.role === "audio")?.id;
    if (!audioId) return;
    let alive = true;
    void blobUrl(audioId).then((url) => {
      if (alive) setAudio(url);
    });
    return () => {
      alive = false;
    };
  }, [memory]);

  if (!memory || memory.deletedAt) {
    return (
      <Screen title="Memory">
        <p className="hint">This memory is not available.</p>
      </Screen>
    );
  }

  const when = new Date(memory.reminderAt ?? Date.now()).toISOString().slice(0, 16);

  return (
    <Screen
      title="Memory"
      action={
        <button className="icon-btn" onClick={() => setConfirm(true)}>
          Delete
        </button>
      }
    >
      <div className="stack">
        {memory.status === "failed" ? (
          <div className="banner">
            <div>
              <strong>Something went wrong while analysing this content.</strong>
              <span>{memory.statusError || "You can reanalyse without losing the original."}</span>
            </div>
          </div>
        ) : null}
        {memory.thumbId ? <Hero id={memory.thumbId} alt={memory.title} /> : null}
        <h2 style={{ fontSize: 28, fontWeight: 700, letterSpacing: "-0.03em" }}>{memory.title}</h2>
        <p className="fine">
          {sourceLabel(memory)} · {formatWhen(memory.createdAt)}
          {memory.provider && memory.provider !== "local" ? ` · ${memory.provider}` : ""}
        </p>
        <p>{memory.summary}</p>
        {memory.tags.length ? (
          <div className="tags">
            {memory.tags.map((tag) => (
              <span key={tag} className="tag">
                {tag}
              </span>
            ))}
          </div>
        ) : null}
        {memory.body ? <p style={{ whiteSpace: "pre-wrap", lineHeight: 1.5 }}>{memory.body}</p> : null}
        {memory.ocr ? (
          <div>
            <p className="section-label" style={{ marginLeft: 0 }}>
              Text in image
            </p>
            <p style={{ whiteSpace: "pre-wrap" }}>{memory.ocr}</p>
          </div>
        ) : null}
        {audio ? <audio controls src={audio} style={{ width: "100%" }} /> : null}
        {memory.sourceUrl ? (
          <a href={memory.sourceUrl} style={{ color: "var(--color-accent)", fontWeight: 700 }}>
            Open link
          </a>
        ) : null}
        <p className="fine">{tokenHint(memory)}</p>
        <button className="text-btn" onClick={() => void reanalyse(memory.id)} disabled={memory.status === "analysing"}>
          {memory.status === "analysing" ? "Analysing…" : "Reanalyse"}
        </button>
        {(memory.kind === "text" || memory.kind === "share" || memory.kind === "voice") && (
          <button className="text-btn" onClick={() => nav.push({ t: "text", id: memory.id })}>
            Edit text
          </button>
        )}
        <p className="section-label" style={{ marginLeft: 0 }}>
          Collections
        </p>
        <div className="tags">
          {collections.map((collection) => {
            const on = memory.collectionIds.includes(collection.id);
            return (
              <button key={collection.id} className={on ? "chip on" : "chip"} onClick={() => void toggleCollection(memory.id, collection.id)}>
                {collection.name}
              </button>
            );
          })}
        </div>
        <form
          className="stack"
          style={{ padding: 0 }}
          onSubmit={(event) => {
            event.preventDefault();
            void createCollection(name).then((collectionId) => {
              if (collectionId) void toggleCollection(memory.id, collectionId);
              setName("");
            });
          }}
        >
          <input className="field" value={name} placeholder="New collection" onChange={(e) => setName(e.target.value)} />
        </form>
        <label className="fine">
          Reminder
          <input
            className="field"
            type="datetime-local"
            value={memory.reminderAt ? when : ""}
            onChange={(event) => {
              const value = event.target.value;
              void setReminder(memory.id, value ? new Date(value).getTime() : null);
            }}
          />
        </label>
        {related.length ? (
          <>
            <p className="section-label" style={{ marginLeft: 0 }}>
              Related
            </p>
            {related.map((item) => (
              <button key={item.id} className="row group" onClick={() => nav.push({ t: "detail", id: item.id })}>
                {item.title}
              </button>
            ))}
          </>
        ) : null}
      </div>
      {confirm ? (
        <>
          <button className="cover" aria-label="Close" onClick={() => setConfirm(false)} />
          <div className="sheet">
            <div className="handle" />
            <h2 style={{ fontSize: 22, fontWeight: 700 }}>Delete this memory?</h2>
            <p className="fine" style={{ margin: "8px 0 16px" }}>
              {useMemory.getState().prefs.recycleBin
                ? "It stays in the recycle bin for 30 days. The original is not removed until then."
                : "This permanently deletes the original from this device."}
            </p>
            <button
              className="cta"
              onClick={() => {
                void softDelete([memory.id]).then(() => nav.back());
              }}
            >
              Delete
            </button>
          </div>
        </>
      ) : null}
    </Screen>
  );
}

function Hero({ id, alt }: { id: string; alt: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void blobUrl(id).then((value) => {
      if (alive) setUrl(value);
    });
    return () => {
      alive = false;
    };
  }, [id]);
  if (!url) return null;
  return (
    <img
      src={url}
      alt={alt}
      style={{ width: "100%", maxHeight: 360, objectFit: "cover", borderRadius: 22 }}
    />
  );
}
