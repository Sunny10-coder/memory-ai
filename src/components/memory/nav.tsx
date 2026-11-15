import { createContext, useContext } from "react";

export type Frame =
  | { t: "home" }
  | { t: "detail"; id: string }
  | { t: "collections" }
  | { t: "collection"; id: string }
  | { t: "settings" }
  | { t: "assist" }
  | { t: "language" }
  | { t: "permissions" }
  | { t: "privacy" }
  | { t: "storage" }
  | { t: "backup" }
  | { t: "about" }
  | { t: "contact" }
  | { t: "ai" }
  | { t: "recycle" }
  | { t: "search" }
  | { t: "voice" }
  | { t: "text"; id?: string }
  | { t: "images" }
  | { t: "camera" }
  | { t: "share" };

type NavApi = {
  frame: Frame;
  push: (frame: Frame) => void;
  back: () => void;
};

const NavContext = createContext<NavApi | null>(null);

export const NavProvider = NavContext.Provider;

export function useNav(): NavApi {
  const value = useContext(NavContext);
  if (!value) throw new Error("Navigation is unavailable");
  return value;
}
