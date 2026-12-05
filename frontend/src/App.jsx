import React, { useState } from "react";
import Dashboard from "./Dashboard.jsx";
import Login from "./Login.jsx";

const API_URL =
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? "" : "http://127.0.0.1:5000");

export default function App() {
  const [session, setSession] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("traffic-control-session")) || null;
    } catch {
      return null;
    }
  });

  function signOut() {
    localStorage.removeItem("traffic-control-session");
    setSession(null);
  }

  if (!session?.access_token) {
    return (
      <Login
        apiUrl={API_URL}
        onAuthenticated={(value) => {
          localStorage.setItem("traffic-control-session", JSON.stringify(value));
          setSession(value);
        }}
      />
    );
  }
  return <Dashboard apiUrl={API_URL} session={session} onSignOut={signOut} />;
}
