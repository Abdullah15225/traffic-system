import React from "react";
import { createRoot } from "react-dom/client";
import "./theme.css";
import App from "./App.jsx";

try {
  const savedTheme = localStorage.getItem("traffic-control-theme") === "light" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", savedTheme);
} catch {
  document.documentElement.setAttribute("data-theme", "dark");
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
