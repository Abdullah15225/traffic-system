import React from "react";

export default function ThemeToggle({ theme, onToggle, className = "", style = {} }) {
  const isDark = theme !== "light";

  return (
    <button
      type="button"
      onClick={onToggle}
      className={`theme-toggle-btn ${className}`.trim()}
      style={style}
      aria-label={isDark ? "Switch to bright white mode" : "Switch to dark mode"}
      title={isDark ? "Switch to bright white mode" : "Switch to dark mode"}
      data-testid="theme-toggle-button"
    >
      {isDark ? (
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="4.2" stroke="#fbbf24" strokeWidth="1.9" />
          <path
            d="M12 2.5v2.3M12 19.2v2.3M4.93 4.93l1.63 1.63M17.44 17.44l1.63 1.63M2.5 12h2.3M19.2 12h2.3M4.93 19.07l1.63-1.63M17.44 6.56l1.63-1.63"
            stroke="#fbbf24"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </svg>
      ) : (
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"
            stroke="#1e293b"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </button>
  );
}
