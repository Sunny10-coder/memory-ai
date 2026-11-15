import { useEffect, useState, type ReactNode } from "react";
import { blobUrl } from "@/lib/memory/store";
import { BackIcon, CheckIcon } from "./icons";
import { useNav, type Frame } from "./nav";

export function Thumb({ id, label, fill }: { id?: string | null; label?: string; fill?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    void blobUrl(id).then((value) => {
      if (alive) setUrl(value);
    });
    return () => {
      alive = false;
    };
  }, [id]);
  if (fill) return url ? <img src={url} alt={label ?? ""} /> : null;
  return (
    <div className="thumb" aria-hidden>
      {url ? <img src={url} alt={label ?? ""} /> : null}
    </div>
  );
}

export function Screen({
  title,
  children,
  plain,
  action,
}: {
  title: string;
  children: ReactNode;
  plain?: boolean;
  action?: ReactNode;
}) {
  const nav = useNav();
  return (
    <div className="full">
      <header className="topbar">
        <button className="icon-btn" aria-label="Back" onClick={() => nav.back()}>
          <BackIcon />
        </button>
        <h1>{title}</h1>
        {action ?? <span className="icon-btn" />}
      </header>
      <div className={plain ? "scroll plain" : "scroll plain"}>{children}</div>
    </div>
  );
}

export function Toggle({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      className={on ? "toggle on" : "toggle"}
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onClick}
    >
      <i />
    </button>
  );
}

export function Check({ on }: { on: boolean }) {
  return <span className={on ? "check on" : "check"}>{on ? <CheckIcon /> : null}</span>;
}

export function go(frame: Frame) {
  return frame;
}
