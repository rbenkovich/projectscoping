import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { completeSalesforceLogin } from "./lib/sfconnect";
import "./styles.css";

void completeSalesforceLogin().then((handled) => {
  if (handled) return;
  createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
});
