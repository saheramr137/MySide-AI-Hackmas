import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { z } from "zod";
import { App } from "./app/app";
import "@fontsource-variable/instrument-sans/wdth.css";
import "@fontsource-variable/readex-pro";
import "./styles/index.css";

// The page may not turn text into code, so Zod must not try to.
z.config({ jitless: true });

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
