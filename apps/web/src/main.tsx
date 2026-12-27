import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import "./styles.css";

try {
  const t = localStorage.getItem("kb-theme");
  if (t === "dark" || t === "light") document.documentElement.dataset.theme = t;
} catch { /* storage blocked */ }

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
