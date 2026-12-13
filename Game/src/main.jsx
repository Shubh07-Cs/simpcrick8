import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource/nunito/latin-800-italic.css";
import "@fontsource/nunito/latin-900-italic.css";
import "@fontsource/nunito/latin-900.css";
import "@fontsource/commissioner/latin-600.css";
import "@fontsource/commissioner/latin-700.css";
import "@fontsource/bangers/latin-400.css";
import "@fontsource/nunito/latin-700.css";
import "@fontsource/nunito/latin-800.css";
import "./styles.css";
import App from "./App.jsx";
import { poki } from "./game/poki";

poki.init(); // never blocks the game: it starts either way

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
