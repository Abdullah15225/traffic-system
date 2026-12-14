import React, { useEffect, useState } from "react";
import Dashboard from "./Dashboard.jsx";
import Login from "./Login.jsx";

const API_URL =
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? "" : "http://127.0.0.1:5000");

export default function App() {
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem("traffic-control-theme") === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });

  const [session, setSession] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("traffic-control-session")) || null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("traffic-control-theme", theme);
    } catch {
      // ignore storage errors
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", theme === "light" ? "#ffffff" : "#0b1424");
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  };

  function signOut() {
    localStorage.removeItem("traffic-control-session");
    setSession(null);
  }

  if (!session?.access_token) {
    return (
      <Login
        apiUrl={API_URL}
        theme={theme}
        onToggleTheme={toggleTheme}
        onAuthenticated={(value) => {
          localStorage.setItem("traffic-control-session", JSON.stringify(value));
          setSession(value);
        }}
      />
    );
  }
  return (
    <Dashboard
      apiUrl={API_URL}
      session={session}
      onSignOut={signOut}
      theme={theme}
      onToggleTheme={toggleTheme}
    />
  );
}
