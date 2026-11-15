import { useEffect, useState } from "react";
import { classifySaved, firstUrl } from "@/lib/memory/logic";
import { useMemory } from "@/lib/memory/store";
import {
  CameraIcon,
  ImageIcon,
  MicIcon,
  TextIcon,
} from "./icons";
import { CollectionView, CollectionsView } from "./collections";
import { CameraCapture, ImageCapture, ShareCapture, TextCapture, VoiceCapture } from "./capture";
import { DetailView } from "./detail";
import { HomeView } from "./home";
import { NavProvider, type Frame } from "./nav";
import { SearchView } from "./search";
import {
  AboutView,
  AiView,
  AssistView,
  BackupView,
  ContactView,
  LanguageView,
  PermissionsView,
  PrivacyView,
  RecycleView,
  SettingsView,
  StorageView,
} from "./settings";

export function MemoryApp() {
  const hydrate = useMemory((s) => s.hydrate);
  const prefs = useMemory((s) => s.prefs);
  const unlocked = useMemory((s) => s.unlocked);
  const unlock = useMemory((s) => s.unlock);
  const toast = useMemory((s) => s.toast);
  const consentId = useMemory((s) => s.consentId);
  const allowCloud = useMemory((s) => s.allowCloud);
  const softDelete = useMemory((s) => s.softDelete);
  const kick = useMemory((s) => s.kick);
  const capture = useMemory((s) => s.capture);
  const [stack, setStack] = useState<Frame[]>([{ t: "home" }]);
  const [menu, setMenu] = useState<"plus" | "more" | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [online, setOnline] = useState(true);
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState(false);
  const frame = stack[stack.length - 1] ?? { t: "home" };

  useEffect(() => {
    void hydrate();
    const onPop = () => setStack((current) => (current.length > 1 ? current.slice(0, -1) : current));
    window.addEventListener("popstate", onPop);
    const up = () => {
      setOnline(true);
      kick();
    };
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    setOnline(navigator.onLine);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, [hydrate, kick]);

  useEffect(() => {
    if (!unlocked) return;
    const onShare = (event: Event) => {
      const text = String((event as CustomEvent<{ text?: string }>).detail?.text ?? "").trim();
      if (!text) return;
      const sorted = classifySaved(text);
      void capture({
        kind: "share",
        body: text,
        sourceApp: "Share",
        sourceUrl: firstUrl(text),
        collection: sorted.folder || undefined,
        tags: sorted.tags,
      }).then((id) => {
        if (!id) return;
        const collectionId = useMemory.getState().memories.find((m) => m.id === id)?.collectionIds.at(-1);
        if (!collectionId) return;
        setMenu(null);
        setStack((current) => [...current, { t: "collection", id: collectionId }]);
      });
    };
    window.addEventListener("memory-share", onShare);
    return () => window.removeEventListener("memory-share", onShare);
  }, [unlocked, capture]);

  function push(next: Frame) {
    setMenu(null);
    setStack((current) => [...current, next]);
  }

  function back() {
    setMenu(null);
    setStack((current) => (current.length > 1 ? current.slice(0, -1) : [{ t: "home" }]));
  }

  function toggleSelected(id: string) {
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  if (!unlocked) {
    return (
      <div className="stage">
        <div className="phone">
          <div className="lock">
            <h1 className="wordmark" style={{ textAlign: "center" }}>
              Memory
            </h1>
            <p className="fine" style={{ textAlign: "center" }}>
              {pinError ? "Wrong PIN" : "Enter your PIN"}
            </p>
            <div className="dots" aria-hidden>
              {pin.split("").map((_, index) => (
                <i key={index} className="on" />
              ))}
            </div>
            <div className="pad">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"].map((key) => (
                <button
                  key={key || "blank"}
                  disabled={!key}
                  onClick={() => {
                    if (key === "⌫") {
                      setPin((value) => value.slice(0, -1));
                      return;
                    }
                    const next = (pin + key).slice(0, 8);
                    setPin(next);
                    if (next.length >= 4) {
                      void unlock(next).then((ok) => {
                        if (!ok && next.length >= (prefs.pinHash ? 4 : 4)) {
                          setPinError(true);
                          setPin("");
                        }
                      });
                    }
                  }}
                >
                  {key}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <NavProvider value={{ frame, push, back }}>
      <div className="stage">
        <div
          className="phone"
          onTouchStart={(event) => {
            if (!prefs.swipeToSave || event.touches.length < 3) return;
            const start = event.touches[0]?.clientY ?? 0;
            const end = (ev: TouchEvent) => {
              const y = ev.changedTouches[0]?.clientY ?? start;
              if (y - start > 70) {
                window.localStorage.setItem(
                  "memory-ai-draft",
                  `Screen note · ${new Date().toLocaleString()}\n`,
                );
                push({ t: "text" });
              }
              window.removeEventListener("touchend", end);
            };
            window.addEventListener("touchend", end);
          }}
        >
          {frame.t === "home" ? (
            <HomeView
              menu={menu}
              setMenu={setMenu}
              selecting={selecting}
              setSelecting={(on) => {
                setSelecting(on);
                if (!on) setSelected([]);
              }}
              selected={selected}
              toggleSelected={toggleSelected}
            />
          ) : null}
          {frame.t === "detail" ? <DetailView id={frame.id} /> : null}
          {frame.t === "collections" ? <CollectionsView /> : null}
          {frame.t === "collection" ? <CollectionView id={frame.id} /> : null}
          {frame.t === "settings" ? <SettingsView /> : null}
          {frame.t === "assist" ? <AssistView /> : null}
          {frame.t === "language" ? <LanguageView /> : null}
          {frame.t === "permissions" ? <PermissionsView /> : null}
          {frame.t === "privacy" ? <PrivacyView /> : null}
          {frame.t === "storage" ? <StorageView /> : null}
          {frame.t === "backup" ? <BackupView /> : null}
          {frame.t === "about" ? <AboutView /> : null}
          {frame.t === "contact" ? <ContactView /> : null}
          {frame.t === "ai" ? <AiView /> : null}
          {frame.t === "recycle" ? <RecycleView /> : null}
          {frame.t === "search" ? <SearchView /> : null}
          {frame.t === "voice" ? <VoiceCapture /> : null}
          {frame.t === "text" ? <TextCapture id={frame.id} /> : null}
          {frame.t === "images" ? <ImageCapture /> : null}
          {frame.t === "camera" ? <CameraCapture /> : null}
          {frame.t === "share" ? <ShareCapture /> : null}
          {!online && frame.t === "home" ? <p className="offline">Offline — memories stay on this device.</p> : null}
          {menu ? (
            <>
              <button className="cover" aria-label="Close menu" onClick={() => setMenu(null)} />
              <div className={menu === "more" ? "menu wide" : "menu"} role="menu">
                {menu === "plus" ? (
                  <>
                    <button onClick={() => push({ t: "voice" })}>
                      <MicIcon /> Voice note
                    </button>
                    <button onClick={() => push({ t: "text" })}>
                      <TextIcon /> Text
                    </button>
                    <button onClick={() => push({ t: "images" })}>
                      <ImageIcon /> Image
                    </button>
                    <button onClick={() => push({ t: "camera" })}>
                      <CameraIcon /> Camera
                    </button>
                  </>
                ) : (
                  <>
                    <button onClick={() => push({ t: "settings" })}>Memory settings</button>
                    <button
                      onClick={() => {
                        setSelecting(true);
                        setMenu(null);
                      }}
                    >
                      Select
                    </button>
                    <button onClick={() => push({ t: "share" })}>Add from another app</button>
                    <button onClick={() => push({ t: "recycle" })}>Recycle bin</button>
                    <button onClick={() => push({ t: "backup" })}>Backup and restore</button>
                  </>
                )}
              </div>
            </>
          ) : null}
          {selecting && frame.t === "home" ? (
            <div className="select-bar">
              <button
                onClick={() => {
                  void softDelete(selected);
                  setSelected([]);
                  setSelecting(false);
                }}
                disabled={!selected.length}
              >
                Delete
              </button>
              <button
                onClick={() => {
                  setSelecting(false);
                  setSelected([]);
                }}
              >
                Cancel
              </button>
            </div>
          ) : null}
          {consentId ? (
            <>
              <button className="cover" style={{ background: "color-mix(in srgb, #000 45%, transparent)" }} aria-label="Dismiss" onClick={() => void allowCloud(false)} />
              <div className="sheet">
                <div className="handle" />
                <h2 style={{ fontSize: 22, fontWeight: 700 }}>Analyse with AI?</h2>
                <p className="fine" style={{ margin: "8px 0 16px" }}>
                  The original stays on this device. Allowing this sends the text, and a small photo preview if you
                  saved an image, to your selected provider for a title, summary and tags.
                </p>
                <button className="cta" onClick={() => void allowCloud(true)}>
                  Allow cloud AI
                </button>
                <button className="text-btn" style={{ width: "100%", marginTop: 8 }} onClick={() => void allowCloud(false)}>
                  Keep on device
                </button>
              </div>
            </>
          ) : null}
          {toast ? <div className="toast">{toast}</div> : null}
        </div>
      </div>
    </NavProvider>
  );
}
