import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { DataProvider } from "./store.jsx";
import { UiProvider } from "./ui.jsx";
import App from "./App.jsx";
import "./styles.css";

try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <DataProvider>
      <UiProvider>
        <App />
      </UiProvider>
    </DataProvider>
  </StrictMode>
);
