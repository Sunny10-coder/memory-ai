import { useRef, useState } from "react";
import { estimateTokens, languageName } from "@/lib/memory/logic";
import { useMemory } from "@/lib/memory/store";
import type { AiLanguage, ProviderId } from "@/lib/memory/types";
import { Screen, Toggle } from "./bits";
import { CameraIcon, MicIcon } from "./icons";
import { useNav } from "./nav";

const LANGS: { id: AiLanguage; label: string }[] = [
  { id: "match", label: "Match content" },
  { id: "en", label: "English" },
  { id: "ml", label: "Malayalam" },
  { id: "hi", label: "Hindi" },
  { id: "ta", label: "Tamil" },
  { id: "ar", label: "Arabic" },
];

const GEMINI_MODELS = ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"];
const NVIDIA_MODELS = ["meta/llama-3.3-70b-instruct", "meta/llama-3.2-90b-vision-instruct"];

export function SettingsView() {
  const nav = useNav();
  const prefs = useMemory((s) => s.prefs);
  const setPref = useMemory((s) => s.setPref);
  return (
    <Screen title="Memory settings">
      <div className="group">
        <button className="row" onClick={() => nav.push({ t: "assist" })}>
          Memory assist
        </button>
        <button className="row" onClick={() => nav.push({ t: "language" })}>
          AI language
        </button>
      </div>
      <div className="group">
        <div className="row">
          <span>Swipe to save</span>
          <Toggle
            label="Swipe to save"
            on={prefs.swipeToSave}
            onClick={() => void setPref({ swipeToSave: !prefs.swipeToSave })}
          />
        </div>
      </div>
      <p className="hint">Swipe down with three fingers to add a screen to Memory.</p>
      <div className="group">
        <div className="row">
          <span>Voice note shortcut</span>
          <Toggle
            label="Voice note shortcut"
            on={prefs.voiceShortcut}
            onClick={() => void setPref({ voiceShortcut: !prefs.voiceShortcut })}
          />
        </div>
      </div>
      <p className="hint">
        Press the Side and Volume up buttons at the same time to start a voice note. Here, touch and hold the
        search microphone.
      </p>
      <div className="group">
        <div className="row">
          <button onClick={() => nav.push({ t: "recycle" })} style={{ fontWeight: 700, fontSize: 17 }}>
            Recycle bin
          </button>
          <Toggle
            label="Recycle bin"
            on={prefs.recycleBin}
            onClick={() => void setPref({ recycleBin: !prefs.recycleBin })}
          />
        </div>
      </div>
      <p className="hint">Keep deleted memories for 30 days.</p>
      <p className="section-label">Privacy</p>
      <div className="group">
        <button className="row" onClick={() => nav.push({ t: "privacy" })}>
          Privacy Notice
        </button>
        <button className="row" onClick={() => nav.push({ t: "permissions" })}>
          Permissions
        </button>
      </div>
      <div className="group" style={{ marginTop: 16 }}>
        <button className="row" onClick={() => nav.push({ t: "about" })}>
          About Memory
        </button>
        <button className="row" onClick={() => nav.push({ t: "contact" })}>
          Contact us
        </button>
      </div>
      <p className="section-label">Intelligence and data</p>
      <div className="group">
        <button className="row" onClick={() => nav.push({ t: "ai" })}>
          AI provider
        </button>
        <button className="row" onClick={() => nav.push({ t: "storage" })}>
          Storage
        </button>
        <button className="row" onClick={() => nav.push({ t: "backup" })}>
          Backup and restore
        </button>
        <div className="row">
          <span>Theme</span>
          <button className="chip" onClick={() => void setPref({ theme: prefs.theme === "dark" ? "light" : "dark" })}>
            {prefs.theme === "dark" ? "Dark" : "Light"}
          </button>
        </div>
      </div>
    </Screen>
  );
}

export function AssistView() {
  const prefs = useMemory((s) => s.prefs);
  const setPref = useMemory((s) => s.setPref);
  return (
    <Screen title="Memory assist">
      <div className="group">
        <div className="row">
          <span>Memory assist</span>
          <Toggle
            label="Memory assist"
            on={prefs.memoryAssist}
            onClick={() => void setPref({ memoryAssist: !prefs.memoryAssist })}
          />
        </div>
      </div>
      <p className="hint">
        Titles, summaries and tags are added after you save. Originals stay on this device even if analysis
        fails. Cloud analysis runs only after you allow it.
      </p>
    </Screen>
  );
}

export function LanguageView() {
  const prefs = useMemory((s) => s.prefs);
  const setPref = useMemory((s) => s.setPref);
  return (
    <Screen title="AI language">
      <div className="group">
        {LANGS.map((lang) => (
          <button key={lang.id} className="row" onClick={() => void setPref({ aiLanguage: lang.id })}>
            <span>{lang.label}</span>
            {prefs.aiLanguage === lang.id ? <span className="fine">On</span> : null}
          </button>
        ))}
      </div>
      <p className="hint">Current: {languageName(prefs.aiLanguage)}. Voice notes can still use their own language.</p>
    </Screen>
  );
}

export function PermissionsView() {
  const [mic, setMic] = useState("Not requested");
  return (
    <Screen title="Permissions">
      <p className="section-label">Optional permissions</p>
      <button
        className="perm"
        onClick={() => {
          void navigator.mediaDevices
            .getUserMedia({ audio: true })
            .then((stream) => {
              stream.getTracks().forEach((track) => track.stop());
              setMic("Allowed");
            })
            .catch(() => setMic("Blocked"));
        }}
      >
        <MicIcon />
        <span>
          <strong>Microphone</strong>
          <span>Used to add voice notes · {mic}</span>
        </span>
      </button>
      <div className="perm">
        <CameraIcon />
        <span>
          <strong>Photos and videos</strong>
          <span>Used to add images you pick or capture</span>
        </span>
      </div>
      <p className="hint">You can still use the app's basic functions without allowing the optional permissions.</p>
    </Screen>
  );
}

export function PrivacyView() {
  const setPref = useMemory((s) => s.setPref);
  const prefs = useMemory((s) => s.prefs);
  const nav = useNav();
  return (
    <Screen title="Privacy Notice">
      <div className="stack">
        <p>
          Memories, recordings, images and transcripts stay in this browser on your device. There is no account.
        </p>
        <p>
          If you allow cloud processing, only the text needed for that action — and a small image preview when you
          saved a photo — is sent to the provider you select. Memory does not keep a remote copy.
        </p>
        <p>
          Gemini and NVIDIA keys are encrypted in this browser with a key that cannot be exported. On a compromised
          device they can still be used by this app. They are not written into the app itself.
        </p>
        <div className="group">
          <div className="row">
            <span>Cloud processing</span>
            <Toggle
              label="Cloud processing"
              on={prefs.cloudConsent}
              onClick={() => void setPref({ cloudConsent: !prefs.cloudConsent })}
            />
          </div>
          <button className="row" onClick={() => nav.push({ t: "ai" })}>
            App lock and providers
          </button>
        </div>
      </div>
    </Screen>
  );
}

export function AboutView() {
  return (
    <Screen title="About Memory">
      <div className="stack">
        <h2 style={{ fontSize: 32, fontWeight: 700 }}>Memory AI</h2>
        <p>Version 1.0</p>
        <p className="fine">
          An independent memory notebook inspired by a simple capture flow. Not affiliated with Samsung.
        </p>
        <p className="fine">
          Add it to your Home screen from the browser menu for one-tap access. System-wide sharing from other apps
          and hardware-button shortcuts need a native Android install; use Add from another app, the plus button, or
          a three-finger swipe here.
        </p>
      </div>
    </Screen>
  );
}

export function ContactView() {
  return (
    <Screen title="Contact us">
      <p className="hint">
        Memory AI does not send feedback off this device. Questions about a memory stay in your local assistant.
      </p>
    </Screen>
  );
}

export function StorageView() {
  const memories = useMemory((s) => s.memories);
  const wipe = useMemory((s) => s.wipe);
  const [armed, setArmed] = useState("");
  const bytes = memories.reduce(
    (sum, memory) => sum + memory.attachments.reduce((inner, file) => inner + file.size, 0),
    0,
  );
  return (
    <Screen title="Storage">
      <div className="group">
        <div className="row">
          <span>Memories</span>
          <span className="fine">{memories.filter((m) => !m.deletedAt).length}</span>
        </div>
        <div className="row">
          <span>Attachments</span>
          <span className="fine">{formatBytes(bytes)}</span>
        </div>
      </div>
      <p className="hint">Counts original files you saved. Thumbnails are extra and stay on this device.</p>
      <div className="stack">
        <input className="field" value={armed} placeholder="Type DELETE to erase everything" onChange={(e) => setArmed(e.target.value)} />
        <button className="cta danger" style={{ background: "transparent", color: "var(--color-danger)" }} disabled={armed !== "DELETE"} onClick={() => void wipe()}>
          Delete all local data
        </button>
      </div>
    </Screen>
  );
}

export function BackupView() {
  const exportBackup = useMemory((s) => s.exportBackup);
  const importBackup = useMemory((s) => s.importBackup);
  const flash = useMemory((s) => s.flash);
  const [pass, setPass] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <Screen title="Backup and restore">
      <div className="stack">
        <p className="fine">
          Backups are encrypted on this device with your passphrase, then saved wherever you choose. Attachments are
          included. Duplicate memories are skipped on restore.
        </p>
        <input className="field" type="password" value={pass} placeholder="Passphrase" onChange={(e) => setPass(e.target.value)} />
        <button className="cta" style={{ marginTop: 0 }} onClick={() => void exportBackup(pass)}>
          Download encrypted backup
        </button>
        <button className="text-btn" onClick={() => fileRef.current?.click()}>
          Restore from file
        </button>
        <input
          ref={fileRef}
          hidden
          type="file"
          accept=".mia,application/octet-stream"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            void importBackup(file, pass).then((message) => flash(message));
          }}
        />
      </div>
    </Screen>
  );
}

export function AiView() {
  const prefs = useMemory((s) => s.prefs);
  const secrets = useMemory((s) => s.secrets);
  const grok = useMemory((s) => s.grok);
  const setPref = useMemory((s) => s.setPref);
  const setSecret = useMemory((s) => s.setSecret);
  const testProvider = useMemory((s) => s.testProvider);
  const setPin = useMemory((s) => s.setPin);
  const clearPin = useMemory((s) => s.clearPin);
  const [gemini, setGemini] = useState(secrets.gemini);
  const [nvidia, setNvidia] = useState(secrets.nvidia);
  const [pin, setPinValue] = useState("");
  const [status, setStatus] = useState("");
  const sample = estimateTokens("A short memory of about twenty words is a small request.");
  const providers: { id: ProviderId; label: string }[] = [
    { id: "grok", label: "Grok" },
    { id: "gemini", label: "Gemini" },
    { id: "nvidia", label: "NVIDIA" },
    { id: "local", label: "On device" },
  ];
  return (
    <Screen title="AI provider">
      <div className="stack">
        <p className="fine">Primary provider</p>
        <div className="tags">
          {providers.map((provider) => (
            <button
              key={provider.id}
              className={prefs.primaryProvider === provider.id ? "chip on" : "chip"}
              onClick={() => void setPref({ primaryProvider: provider.id })}
            >
              {provider.label}
            </button>
          ))}
        </div>
        <div className="group">
          <div className="row">
            <span>Automatic fallback</span>
            <Toggle label="Automatic fallback" on={prefs.fallback} onClick={() => void setPref({ fallback: !prefs.fallback })} />
          </div>
          <div className="row">
            <span>Cloud processing</span>
            <Toggle label="Cloud processing" on={prefs.cloudConsent} onClick={() => void setPref({ cloudConsent: !prefs.cloudConsent })} />
          </div>
          <div className="row">
            <span>Send image previews</span>
            <Toggle
              label="Send image previews"
              on={prefs.sendImagePreviews}
              onClick={() => void setPref({ sendImagePreviews: !prefs.sendImagePreviews })}
            />
          </div>
        </div>
        <p className="fine">Built-in Grok: {grok ? "available" : "check when you test or analyse"}.</p>
        <p className="fine">Gemini</p>
        <input className="field" type="password" value={gemini} placeholder="GEMINI_API_KEY" onChange={(e) => setGemini(e.target.value)} />
        <div className="tags">
          {GEMINI_MODELS.map((model) => (
            <button key={model} className={prefs.geminiModel === model ? "chip on" : "chip"} onClick={() => void setPref({ geminiModel: model })}>
              {model}
            </button>
          ))}
        </div>
        <button className="text-btn" onClick={() => void setSecret("gemini", gemini)}>
          Save Gemini key
        </button>
        <p className="fine">NVIDIA · https://integrate.api.nvidia.com/v1</p>
        <input className="field" type="password" value={nvidia} placeholder="NVIDIA_API_KEY" onChange={(e) => setNvidia(e.target.value)} />
        <div className="tags">
          {NVIDIA_MODELS.map((model) => (
            <button key={model} className={prefs.nvidiaModel === model ? "chip on" : "chip"} onClick={() => void setPref({ nvidiaModel: model })}>
              {model.split("/").pop()}
            </button>
          ))}
        </div>
        <input className="field" value={prefs.nvidiaModel} onChange={(e) => void setPref({ nvidiaModel: e.target.value })} />
        <button className="text-btn" onClick={() => void setSecret("nvidia", nvidia)}>
          Save NVIDIA key
        </button>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {(["grok", "gemini", "nvidia"] as const).map((provider) => (
            <button
              key={provider}
              className="text-btn"
              onClick={() => {
                setStatus("Testing…");
                void testProvider(provider).then(setStatus);
              }}
            >
              Test {provider}
            </button>
          ))}
        </div>
        {status ? <p className="fine">{status}</p> : null}
        {prefs.lastAiError ? <p className="fine">Last error: {prefs.lastAiError}</p> : null}
        {prefs.lastUsage ? (
          <p className="fine">
            Last call about {prefs.lastUsage.prompt + prefs.lastUsage.completion} tokens ({prefs.lastUsage.prompt} in,{" "}
            {prefs.lastUsage.completion} out).
          </p>
        ) : (
          <p className="fine">A short note is about {sample} tokens. Estimates use roughly 4 characters per token.</p>
        )}
        <p className="section-label" style={{ marginLeft: 0 }}>
          App lock
        </p>
        <input className="field" inputMode="numeric" value={pin} placeholder="4 or more digits" onChange={(e) => setPinValue(e.target.value)} />
        <button className="text-btn" onClick={() => void setPin(pin)}>
          {prefs.pinHash ? "Change PIN" : "Set PIN"}
        </button>
        {prefs.pinHash ? (
          <button
            className="text-btn"
            onClick={() => {
              void clearPin(pin).then((ok) => setStatus(ok ? "App lock off" : "PIN did not match"));
            }}
          >
            Turn off with PIN
          </button>
        ) : null}
        <p className="fine">
          Your own keys are encrypted in this browser. They are sent only to call the provider you chose, and they
          are not stored on the server. A compromised device can still read an unlocked session.
        </p>
      </div>
    </Screen>
  );
}

export function RecycleView() {
  const memories = useMemory((s) => s.memories.filter((m) => m.deletedAt));
  const restore = useMemory((s) => s.restore);
  const purge = useMemory((s) => s.purge);
  const emptyRecycle = useMemory((s) => s.emptyRecycle);
  return (
    <Screen title="Recycle bin">
      <div className="stack">
        <p className="fine">Deleted memories stay for 30 days, then they and their files are removed.</p>
        {memories.length ? (
          <button className="text-btn danger" onClick={() => void emptyRecycle()}>
            Empty bin
          </button>
        ) : (
          <p className="hint">Recycle bin is empty.</p>
        )}
        {memories.map((memory) => (
          <div key={memory.id} className="group">
            <div className="row">
              <span>{memory.title}</span>
            </div>
            <div className="row">
              <button onClick={() => void restore([memory.id])}>Restore</button>
              <button className="danger" onClick={() => void purge([memory.id])}>
                Delete now
              </button>
            </div>
          </div>
        ))}
      </div>
    </Screen>
  );
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
