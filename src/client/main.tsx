import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { startLiveUpdates } from "./lib/liveUpdates";
import "./index.css";

const rootEl = document.getElementById("root");
if (rootEl) {
  startLiveUpdates();
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
