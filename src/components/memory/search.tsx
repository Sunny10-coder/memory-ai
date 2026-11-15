import { useEffect, useRef, useState } from "react";
import { formatWhen, searchMemories, sourceLabel, wantsAssistant } from "@/lib/memory/logic";
import { useMemory } from "@/lib/memory/store";
import { Screen } from "./bits";
import { MicIcon } from "./icons";
import { useNav } from "./nav";

export function SearchView() {
  const memories = useMemory((s) => s.memories);
  const chats = useMemory((s) => s.chats);
  const searches = useMemory((s) => s.searches);
  const ask = useMemory((s) => s.ask);
  const rememberSearch = useMemory((s) => s.rememberSearch);
  const clearChats = useMemory((s) => s.clearChats);
  const nav = useNav();
  const [query, setQuery] = useState("");
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const result = searchMemories(memories, query, Date.now());

  useEffect(() => {
    input.current?.focus();
  }, []);

  function listen() {
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
      };
    };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      useMemory.getState().flash("Voice search is not available in this browser");
      return;
    }
    const rec = new Ctor();
    rec.lang = "en-US";
    rec.onresult = (ev) => setQuery(ev.results[0]?.[0]?.transcript ?? "");
    rec.onend = () => setListening(false);
    setListening(true);
    rec.start();
  }

  async function submitAsk() {
    if (!query.trim()) return;
    setBusy(true);
    await rememberSearch(query);
    await ask(query, result.hits.map((m) => m.id));
    setBusy(false);
  }

  return (
    <Screen title="Search" plain>
      <div className="stack">
        <div className="search-pill" style={{ width: "100%", maxWidth: "none" }}>
          <input
            ref={input}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search"
            aria-label="Search memories"
            style={{ flex: 1, background: "transparent", border: 0, outline: "none", fontWeight: 600 }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                void rememberSearch(query);
                if (wantsAssistant(query, result.plan)) void submitAsk();
              }
            }}
          />
          <button className="icon-btn" aria-label="Voice search" onClick={listen}>
            <MicIcon />
          </button>
        </div>
        {listening ? <p className="fine">Listening…</p> : null}
        {!query && searches.length ? (
          <div className="tags">
            {searches.map((item) => (
              <button key={item} className="chip" onClick={() => setQuery(item)}>
                {item}
              </button>
            ))}
          </div>
        ) : null}
        {query && wantsAssistant(query, result.plan) ? (
          <button className="cta" style={{ marginTop: 0 }} disabled={busy} onClick={() => void submitAsk()}>
            {busy ? "Asking…" : "Ask Memory"}
          </button>
        ) : null}
        {chats.slice(-4).map((chat) => (
          <div key={chat.id} className="answer">
            <strong>{chat.role === "user" ? "You" : "Memory"}</strong>
            <p>{chat.content}</p>
            {chat.role === "assistant" ? (
              <div className="sources">
                {chat.memoryIds.map((id, index) => {
                  const memory = memories.find((m) => m.id === id);
                  if (!memory) return null;
                  return (
                    <button key={id} onClick={() => nav.push({ t: "detail", id })}>
                      [{index + 1}] {memory.title}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        ))}
        {chats.length ? (
          <button className="text-btn" onClick={() => void clearChats()}>
            Clear conversation
          </button>
        ) : null}
        {query ? (
          <p className="fine">
            {result.semantic
              ? "No exact text match. Closest memories on this device:"
              : result.hits.length
                ? `${result.hits.length} on this device`
                : "No saved memory matches that."}
          </p>
        ) : (
          <p className="fine">Search titles, notes, tags and text from images. Ask a question when you want a grounded answer.</p>
        )}
        {result.hits.map((memory) => (
          <button key={memory.id} className="row group" onClick={() => nav.push({ t: "detail", id: memory.id })}>
            <span>
              {memory.title}
              <span className="fine" style={{ display: "block" }}>
                {sourceLabel(memory)} · {formatWhen(memory.createdAt)}
              </span>
            </span>
          </button>
        ))}
      </div>
    </Screen>
  );
}
