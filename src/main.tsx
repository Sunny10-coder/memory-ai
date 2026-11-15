import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MemoryApp } from "@/components/memory/app";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MemoryApp />
  </StrictMode>,
);
