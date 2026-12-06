import "./lib/polyfills.ts";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { installSound } from "./lib/sound.ts";
import { installView } from "./lib/view.ts";
// Self-hosted fonts (no request to a font service): Fredoka for the text,
// Lilita One for the big numbers.
import "@fontsource/fredoka/latin-500.css";
import "@fontsource/fredoka/latin-600.css";
import "@fontsource/fredoka/latin-700.css";
import "@fontsource/lilita-one/latin-400.css";
import "./styles/index.css";

// The noises of the cave and of the match (sound.ts) start at the first touch.
installSound();
// The phone or the tablet, on a big screen (view.ts), before the first paint.
installView();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
