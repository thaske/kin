import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { startLiveUpdates } from "./lib/liveUpdates";
import { startTheme } from "./lib/theme";
import "./index.css";

const rootEl = document.getElementById("root");
if (rootEl) {
  startTheme();
  startLiveUpdates();
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
