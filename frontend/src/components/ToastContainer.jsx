import React from "react";

export default function ToastContainer({ toasts = [], onDismiss }) {
  if (!toasts.length) return null;

  const palette = {
    success: {
      bg: "var(--green-bg)",
      border: "var(--green-border)",
      color: "var(--green-text)",
      icon: "✓",
    },
    warning: {
      bg: "var(--yellow-bg)",
      border: "var(--yellow-border)",
      color: "var(--yellow-text)",
      icon: "!",
    },
    error: {
      bg: "var(--red-bg)",
      border: "var(--red-border)",
      color: "var(--red-text)",
      icon: "✕",
    },
    info: {
      bg: "var(--blue-bg-med)",
      border: "var(--blue-border-med)",
      color: "var(--text-accent)",
      icon: "i",
    },
  };

  return (
    <div style={styles.container} aria-live="polite">
      {toasts.map((t) => {
        const tone = palette[t.type] || palette.info;
        return (
          <div
            key={t.id}
            style={{
              ...styles.toast,
              background: tone.bg,
              borderColor: tone.border,
              color: tone.color,
            }}
          >
            <span
              style={{
                ...styles.iconBadge,
                borderColor: tone.border,
              }}
            >
              {tone.icon}
            </span>
            <div style={styles.content}>
              {t.title && <div style={styles.title}>{t.title}</div>}
              <div style={styles.message}>{t.message}</div>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              style={{ ...styles.closeBtn, color: tone.color }}
              aria-label="Dismiss notification"
            >
              ×
            </button>
          </div>
        );
      })}
    </div>
  );
}

const styles = {
  container: {
    position: "fixed",
    right: 22,
    bottom: 22,
    zIndex: 9999,
    display: "flex",
    flexDirection: "column",
    gap: 10,
    maxWidth: 360,
    width: "calc(100vw - 44px)",
    pointerEvents: "none",
  },
  toast: {
    pointerEvents: "auto",
    display: "flex",
    alignItems: "flex-start",
    gap: 10,
    padding: "12px 14px",
    borderRadius: 10,
    border: "1px solid",
    boxShadow: "0 10px 28px rgba(0, 0, 0, 0.28)",
    backdropFilter: "blur(8px)",
    animation: "slideInToast 0.2s ease-out",
  },
  iconBadge: {
    width: 20,
    height: 20,
    borderRadius: "50%",
    border: "1px solid",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 11,
    fontWeight: 900,
    flexShrink: 0,
    marginTop: 1,
  },
  content: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 12,
    fontWeight: 800,
    marginBottom: 2,
  },
  message: {
    fontSize: 12,
    fontWeight: 600,
    lineHeight: 1.4,
  },
  closeBtn: {
    background: "transparent",
    border: 0,
    fontSize: 16,
    fontWeight: 700,
    lineHeight: 1,
    cursor: "pointer",
    padding: "0 2px",
    opacity: 0.8,
  },
};
