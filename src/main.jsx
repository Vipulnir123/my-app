import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { BrowserRouter } from "react-router-dom";

ReactDOM.createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>
);

// VitePWA injects its Workbox SW registration automatically in the production build.
// In development, the PWA is not available (devOptions.enabled: false).
// No additional SW registration needed — all install state is managed by
// usePWAInstall hook via localStorage + display-mode detection.
