import React, { useState } from "react";
import "./login.css";
import ThemeToggle from "./components/ThemeToggle.jsx";

export default function Login({ apiUrl, onAuthenticated, theme = "dark", onToggleTheme }) {
  const [mode, setMode] = useState("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [role, setRole] = useState("ADMIN");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function changeMode(nextMode) {
    setMode(nextMode);
    setError("");
    setSuccess("");
    setPassword("");
    setConfirmPassword("");
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    setSuccess("");

    if (mode === "register" && password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = mode === "login"
        ? "/api/login"
        : mode === "register"
          ? "/api/register"
          : "/api/password-recovery-request";
      const body = mode === "login"
        ? { username, password, role }
        : mode === "register"
          ? { username, password, role: "WARDEN" }
          : { username };

      const response = await fetch(`${apiUrl}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "The request could not be completed.");

      if (mode === "login") {
        onAuthenticated(data);
      } else if (mode === "register") {
        setSuccess("Warden account created. You can now sign in.");
        setMode("login");
        setPassword("");
        setConfirmPassword("");
        setRole("WARDEN");
      } else {
        setSuccess(data.message || "Recovery request submitted for administrator review.");
      }
    } catch (reason) {
      setError(reason.message || "Unable to reach the authentication service.");
    } finally {
      setSubmitting(false);
    }
  }

  const titles = {
    login: ["Sign in to control center", "Use your assigned administrator or warden account."],
    register: ["Create warden account", "Public registration creates WARDEN accounts only."],
    forgot: ["Recover your password", "Submit a request for administrator-assisted reset."],
  };

  return (
    <main className="auth-page">
      <div className="auth-layout">
        <section className="auth-hero" aria-label="Traffic Control System overview">
          <div className="auth-brand">
            <ThemeToggle theme={theme} onToggle={onToggleTheme} />
            <div className="auth-mark" aria-hidden="true">
              <svg viewBox="0 0 32 32" width="25" height="25" fill="none">
                <path d="M10 4h12l5 24H5L10 4z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                <path d="M16 7v4m0 4v4m0 4v3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                <path d="M11 8l-1 5m12-5 1 5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
            </div>
            <div>
              <span className="auth-brand-name">TRAFFIC<span>AI</span></span>
              <span className="auth-brand-caption">INTELLIGENT CONTROL SYSTEM</span>
            </div>
          </div>

          <div className="auth-hero-copy">
            <span className="auth-kicker"><span /> SMARTER CITIES, SAFER JOURNEYS</span>
            <h2>Every signal.<br />In sync.</h2>
            <p>Real-time traffic intelligence for a smoother, safer city. Monitor junctions, manage signals, and respond with confidence.</p>
          </div>

          <div className="junction-art" aria-hidden="true">
            <div className="junction-grid" />
            <div className="road road-horizontal"><span /><span /></div>
            <div className="road road-vertical"><span /><span /></div>
            <div className="junction-center">
              <span className="junction-ring" />
              <span className="junction-core" />
            </div>
            <span className="route-point point-north" />
            <span className="route-point point-east" />
            <span className="route-point point-south" />
            <span className="route-point point-west" />
            <span className="route-line route-north" />
            <span className="route-line route-east" />
            <span className="route-line route-south" />
            <span className="route-line route-west" />
            <div className="hero-stat stat-one"><span className="stat-dot green" /> LIVE MONITORING</div>
            <div className="hero-stat stat-two"><span className="stat-dot blue" /> AI TRAFFIC FLOW</div>
          </div>

          <div className="auth-hero-footer">
            <span>TRAFFIC CONTROL CENTER</span>
            <span>SECURE OPERATIONS PORTAL</span>
          </div>
        </section>

        <section className="auth-panel">
          <form onSubmit={submit} className="auth-card">
            <div className="auth-mobile-brand">
              <ThemeToggle theme={theme} onToggle={onToggleTheme} />
              <div className="auth-mark" aria-hidden="true">T</div>
              <span>TRAFFIC<span>AI</span></span>
            </div>
            <div className="auth-form-heading">
              <span className="auth-form-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
                  <path d="M12 12a4 4 0 100-8 4 4 0 000 8zm7 8a7 7 0 00-14 0" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                </svg>
              </span>
              <span className="auth-form-eyebrow">{mode === "login" ? "WELCOME BACK" : mode === "register" ? "GET STARTED" : "ACCOUNT SUPPORT"}</span>
            </div>
            <h1 className="auth-title">{titles[mode][0]}</h1>
            <p className="auth-description">{titles[mode][1]}</p>

            <label className="auth-label" htmlFor="username">Username</label>
            <div className="auth-input-wrap">
              <span className="auth-input-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
                  <circle cx="12" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.6" />
                  <path d="M5 20a7 7 0 0114 0" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </span>
              <input
                id="username"
                autoComplete="username"
                required
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                className="auth-input"
                placeholder="Enter your username"
              />
            </div>

            {mode !== "forgot" && (
              <>
                <label className="auth-label" htmlFor="password">Password</label>
                <div className="auth-input-wrap">
                  <span className="auth-input-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
                      <rect x="4.5" y="10" width="15" height="11" rx="2.5" stroke="currentColor" strokeWidth="1.6" />
                      <path d="M8 10V7a4 4 0 118 0v3m-4 5v2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                    </svg>
                  </span>
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={mode === "register" ? "new-password" : "current-password"}
                    required
                    minLength={mode === "register" ? 12 : undefined}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="auth-input auth-password-input"
                    placeholder={mode === "register" ? "Create a secure password" : "Enter your password"}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    title={showPassword ? "Hide password" : "Show password"}
                    className="auth-password-toggle"
                  >
                    <svg viewBox="0 0 24 24" width="19" height="19" fill="none" aria-hidden="true">
                      {showPassword ? (
                        <>
                          <path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                          <path d="M9.9 5.2A10.8 10.8 0 0112 5c5.2 0 8.7 4.2 9.5 6-.3.7-1.2 2.1-2.7 3.4M6.2 6.2C3.9 7.6 2.8 9.7 2.5 11c.8 1.8 4.3 8 9.5 8 1.1 0 2.1-.2 3-.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                        </>
                      ) : (
                        <>
                          <path d="M2.5 12s3.5-7 9.5-7 9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
                          <circle cx="12" cy="12" r="2.5" stroke="currentColor" strokeWidth="1.8" />
                        </>
                      )}
                    </svg>
                  </button>
                </div>
              </>
            )}

            {mode === "register" && (
              <>
                <label className="auth-label" htmlFor="confirmPassword">Confirm password</label>
                <div className="auth-input-wrap">
                  <span className="auth-input-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
                      <rect x="4.5" y="10" width="15" height="11" rx="2.5" stroke="currentColor" strokeWidth="1.6" />
                      <path d="M8 10V7a4 4 0 118 0v3m-4 5v2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                    </svg>
                  </span>
                  <input
                    id="confirmPassword"
                    type={showConfirmPassword ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    minLength={12}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    className="auth-input auth-password-input"
                    placeholder="Enter your password again"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((visible) => !visible)}
                    aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                    className="auth-password-toggle"
                  >
                    <svg viewBox="0 0 24 24" width="19" height="19" fill="none" aria-hidden="true">
                      {showConfirmPassword ? (
                        <path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8M9.9 5.2A10.8 10.8 0 0112 5c5.2 0 8.7 4.2 9.5 6-.3.7-1.2 2.1-2.7 3.4M6.2 6.2C3.9 7.6 2.8 9.7 2.5 11c.8 1.8 4.3 8 9.5 8 1.1 0 2.1-.2 3-.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                      ) : (
                        <>
                          <path d="M2.5 12s3.5-7 9.5-7 9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
                          <circle cx="12" cy="12" r="2.5" stroke="currentColor" strokeWidth="1.8" />
                        </>
                      )}
                    </svg>
                  </button>
                </div>
                <p className="auth-hint">Use at least 12 characters.</p>
              </>
            )}

            {mode === "login" && (
              <>
                <label className="auth-label" htmlFor="role">Access role</label>
                <div className="auth-input-wrap">
                  <span className="auth-input-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
                      <path d="M12 3l7 3v5c0 4.5-3 7.7-7 10-4-2.3-7-5.5-7-10V6l7-3z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
                      <path d="M9 12l2 2 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <select id="role" value={role} onChange={(event) => setRole(event.target.value)} className="auth-input auth-select">
                    <option value="ADMIN">Administrator</option>
                    <option value="WARDEN">Warden</option>
                  </select>
                </div>
              </>
            )}

            {error && <p role="alert" className="auth-message auth-error">{error}</p>}
            {success && <p role="status" className="auth-message auth-success">{success}</p>}

            <button disabled={submitting} className="auth-submit">
              <span>{submitting
                ? "Please wait…"
                : mode === "login"
                  ? "Sign in to dashboard"
                  : mode === "register"
                    ? "Create Warden account"
                    : "Submit recovery request"}</span>
              {!submitting && mode === "login" && <span aria-hidden="true">→</span>}
            </button>

            {mode === "login" && (
              <>
                <div className="auth-divider"><span>OR</span></div>
                <button
                  type="button"
                  className="auth-demo-btn"
                  onClick={() =>
                    onAuthenticated({
                      access_token: "demo-mode-token",
                      isDemo: true,
                      user: { username: "Demo Commander", role: "ADMIN" },
                    })
                  }
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" aria-hidden="true">
                      <polygon points="6 4 20 12 6 20 6 4" fill="currentColor" />
                    </svg>
                    Launch Simulation Preview
                  </span>
                  <span className="auth-demo-pill">DEMO MODE</span>
                </button>
              </>
            )}

            <div className="auth-links">
              {mode !== "login" && (
                <button type="button" className="auth-link" onClick={() => changeMode("login")}>← Back to sign in</button>
              )}
              {mode === "login" && (
                <>
                  <button type="button" className="auth-link" onClick={() => changeMode("register")}>Create account</button>
                  <button type="button" className="auth-link" onClick={() => changeMode("forgot")}>Forgot password?</button>
                </>
              )}
            </div>
            <div className="auth-security-note">
              <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
                <rect x="3" y="7" width="10" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.3" />
                <path d="M5.5 7V5a2.5 2.5 0 015 0v2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
              </svg>
              Authorized personnel only
            </div>
          </form>
          <p className="auth-copyright">© 2026 Traffic Control System <span>·</span> Secure access portal</p>
        </section>
      </div>
    </main>
  );
}
