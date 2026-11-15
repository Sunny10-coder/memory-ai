import { useMemo, useState } from "react";
import { formatWhen, isGallery, sourceLabel } from "@/lib/memory/logic";
import { useMemory } from "@/lib/memory/store";
import type { Memory } from "@/lib/memory/types";
import { Thumb, Check } from "./bits";
import {
  ChevronIcon,
  DocMark,
  GalleryMark,
  MicIcon,
  MoreIcon,
  PlusIcon,
  SearchIcon,
  SortIcon,
} from "./icons";
import { useNav } from "./nav";

export function HomeView({
  menu,
  setMenu,
  selecting,
  setSelecting,
  selected,
  toggleSelected,
}: {
  menu: "plus" | "more" | null;
  setMenu: (menu: "plus" | "more" | null) => void;
  selecting: boolean;
  setSelecting: (on: boolean) => void;
  selected: string[];
  toggleSelected: (id: string) => void;
}) {
  const nav = useNav();
  const memories = useMemory((s) => s.memories);
  const collections = useMemory((s) => s.collections);
  const prefs = useMemory((s) => s.prefs);
  const setPref = useMemory((s) => s.setPref);
  const dismissReminder = useMemory((s) => s.dismissReminder);
  const [filter, setFilter] = useState<"all" | "memory" | "gallery">("all");
  const alive = memories.filter((m) => !m.deletedAt);
  const hasGallery = alive.some(isGallery);
  const hasMemory = alive.some((m) => !isGallery(m));
  const shown = useMemo(() => {
    const rows = alive.filter((m) => {
      if (filter === "gallery") return isGallery(m);
      if (filter === "memory") return !isGallery(m);
      return true;
    });
    rows.sort((a, b) => (prefs.sort === "newest" ? b.createdAt - a.createdAt : a.createdAt - b.createdAt));
    return rows;
  }, [alive, filter, prefs.sort]);
  const due = alive.filter((m) => m.reminderAt && m.reminderAt <= Date.now() && !m.reminderSeen);

  return (
    <>
      <header className="home-head">
        <h1>{selecting ? `${selected.length} selected` : "Memory"}</h1>
        <div className="icon-row">
          {selecting ? (
            <button className="icon-btn" onClick={() => setSelecting(false)}>
              Done
            </button>
          ) : (
            <>
              <button className="icon-btn" aria-label="Add" onClick={() => setMenu(menu === "plus" ? null : "plus")}>
                <PlusIcon />
              </button>
              <button className="icon-btn" aria-label="More" onClick={() => setMenu(menu === "more" ? null : "more")}>
                <MoreIcon />
              </button>
            </>
          )}
        </div>
      </header>
      <div className="scroll">
        {alive.length === 0 ? (
          <div className="empty">
            <h2>Save memories from anywhere</h2>
            <p>
              Swipe down with three fingers to save screens, press the Volume up and Side buttons to record
              voice notes, or use the Share menu to add content from any app.
            </p>
          </div>
        ) : (
          <>
            {due[0] ? (
              <div className="banner">
                <button onClick={() => nav.push({ t: "detail", id: due[0].id })}>
                  <strong>Reminder</strong>
                  <span>{due[0].title}</span>
                </button>
                <button className="text-btn" onClick={() => void dismissReminder(due[0].id)}>
                  Done
                </button>
              </div>
            ) : null}
            <div className="section-head">
              <h2>Collections</h2>
              <button className="icon-btn" aria-label="All collections" onClick={() => nav.push({ t: "collections" })}>
                <ChevronIcon />
              </button>
            </div>
            {collections.length === 0 ? (
              <button className="create-card" onClick={() => nav.push({ t: "collections" })}>
                <strong>Create your first collection</strong>
                <span>Collections automatically group and organise similar memories for you.</span>
                <em>Create</em>
              </button>
            ) : (
              <div className="hscroll">
                {collections.map((collection) => {
                  const count = alive.filter((m) => m.collectionIds.includes(collection.id)).length;
                  const cover = alive.find((m) => m.id === collection.coverMemoryId)?.thumbId;
                  return (
                    <button
                      key={collection.id}
                      className="ccard"
                      onClick={() => nav.push({ t: "collection", id: collection.id })}
                    >
                      <div className="ccard-cover">
                        {cover ? <Thumb id={cover} fill /> : collection.name.slice(0, 1)}
                      </div>
                      <div className="ccard-meta">
                        <strong>{collection.name}</strong>
                        <span>
                          {count} {count === 1 ? "memory" : "memories"}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
            <div className="filters">
              <button className={filter === "all" ? "chip on" : "chip"} onClick={() => setFilter("all")}>
                All
              </button>
              {hasMemory ? (
                <button className={filter === "memory" ? "chip on" : "chip"} onClick={() => setFilter("memory")}>
                  Memory
                </button>
              ) : null}
              {hasGallery ? (
                <button className={filter === "gallery" ? "chip on" : "chip"} onClick={() => setFilter("gallery")}>
                  Gallery
                </button>
              ) : null}
              <span className="spacer" />
              <button
                className="icon-btn"
                aria-label="Sort"
                onClick={() => void setPref({ sort: prefs.sort === "newest" ? "oldest" : "newest" })}
              >
                <SortIcon />
              </button>
            </div>
            {shown.length === 0 ? <p className="hint">Nothing in this filter yet.</p> : null}
            {shown.map((memory) => (
              <MemoryCard
                key={memory.id}
                memory={memory}
                selecting={selecting}
                selected={selected.includes(memory.id)}
                onOpen={() => {
                  if (selecting) toggleSelected(memory.id);
                  else nav.push({ t: "detail", id: memory.id });
                }}
                onHold={() => {
                  setSelecting(true);
                  toggleSelected(memory.id);
                }}
              />
            ))}
          </>
        )}
      </div>
      {alive.length === 0 ? <div className="empty-fade" aria-hidden /> : null}
      {!selecting ? (
        <div className="dock">
          <div className="search-pill">
            <button
              style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minHeight: 44 }}
              onClick={() => nav.push({ t: "search" })}
            >
              <SearchIcon />
              <span>Search</span>
            </button>
            <MicButton />
          </div>
        </div>
      ) : null}
    </>
  );
}

function MicButton() {
  const nav = useNav();
  const voiceShortcut = useMemory((s) => s.prefs.voiceShortcut);
  return (
    <button
      className="icon-btn"
      aria-label={voiceShortcut ? "Voice. Hold for a voice note" : "Voice search"}
      onClick={() => nav.push({ t: "search" })}
      onContextMenu={(event) => event.preventDefault()}
      onPointerDown={(event) => {
        if (!voiceShortcut) return;
        const target = event.currentTarget;
        const timer = window.setTimeout(() => nav.push({ t: "voice" }), 480);
        const up = () => {
          window.clearTimeout(timer);
          target.removeEventListener("pointerup", up);
          target.removeEventListener("pointerleave", up);
        };
        target.addEventListener("pointerup", up);
        target.addEventListener("pointerleave", up);
      }}
    >
      <MicIcon />
    </button>
  );
}

function MemoryCard({
  memory,
  onOpen,
  onHold,
  selecting,
  selected,
}: {
  memory: Memory;
  onOpen: () => void;
  onHold: () => void;
  selecting: boolean;
  selected: boolean;
}) {
  const failed = memory.status === "failed";
  const title = failed ? "Reanalyse to generate title" : memory.title || "Memory";
  const summary =
    memory.status === "failed"
      ? "Something went wrong while analysing this content."
      : memory.status === "analysing"
        ? "Analysing…"
        : memory.status === "waiting"
          ? "Waiting for connection"
          : memory.status === "retry"
            ? "Retry scheduled"
            : memory.summary;
  const gallery = isGallery(memory);
  return (
    <button
      className={selected ? "mcard selected" : "mcard"}
      onClick={onOpen}
      onContextMenu={(event) => {
        event.preventDefault();
        onHold();
      }}
      onPointerDown={(event) => {
        if (selecting) return;
        const timer = window.setTimeout(onHold, 480);
        const clear = () => window.clearTimeout(timer);
        event.currentTarget.addEventListener("pointerup", clear, { once: true });
        event.currentTarget.addEventListener("pointermove", clear, { once: true });
      }}
    >
      {selecting ? <Check on={selected} /> : null}
      {memory.thumbId || gallery ? (
        <Thumb id={memory.thumbId} label={title} />
      ) : (
        <div className="thumb" aria-hidden>
          {memory.kind === "voice" ? <MicIcon /> : <DocMark />}
        </div>
      )}
      <span className="mbody">
        <h3>{title}</h3>
        <p>{summary}</p>
        <span className="meta">
          {gallery ? <GalleryMark /> : memory.kind === "voice" ? <MicIcon size={14} /> : <DocMark />}
          {sourceLabel(memory)} | {formatWhen(memory.createdAt)}
        </span>
      </span>
    </button>
  );
}
