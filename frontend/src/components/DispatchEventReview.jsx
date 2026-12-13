import React from "react";

export default function DispatchEventReview({ events = [], onConfirm }) {
  if (events.length === 0) {
    return <p style={styles.empty}>No external dispatch events received.</p>;
  }

  return (
    <div style={styles.list}>
      {events.map((event) => (
        <article key={event.dispatch_event_id} style={styles.row}>
          <div>
            <strong>{event.unit_type} · {event.approach_direction}</strong>
            <div style={styles.meta}>
              {event.incident_id} · ETA {event.eta_seconds}s · Priority {event.priority_level}
            </div>
            <div style={styles.meta}>
              {event.source} · {new Date(event.received_at).toLocaleString()}
            </div>
          </div>
          <div style={styles.action}>
            {event.clear_event ? (
              <span style={styles.clear}>CLEAR RECEIVED · NO AUTOMATIC ACTION</span>
            ) : (
              <>
                <span style={styles.review}>OPERATOR CONFIRMATION REQUIRED</span>
                <button
                  type="button"
                  disabled={!onConfirm}
                  onClick={() => onConfirm(event)}
                  style={styles.button}
                >
                  Confirm & simulate priority
                </button>
              </>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}

const styles = {
  empty: { margin: 0, color: "var(--text-muted)", fontSize: 12 },
  list: { display: "grid", gap: 8 },
  row: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    flexWrap: "wrap",
    padding: "12px",
    borderRadius: 8,
    background: "var(--bg-card-inner)",
    border: "1px solid var(--border-divider)",
    color: "var(--text-body)",
    fontSize: 12,
  },
  meta: { marginTop: 4, color: "var(--text-muted)", fontSize: 10 },
  action: { display: "grid", justifyItems: "end", gap: 6 },
  review: { color: "var(--yellow-text)", fontSize: 10, fontWeight: 800 },
  clear: { color: "var(--text-muted)", fontSize: 10, fontWeight: 800 },
  button: {
    border: "1px solid var(--red-border)",
    borderRadius: 6,
    padding: "7px 10px",
    background: "var(--red-bg)",
    color: "var(--red-text)",
    fontSize: 11,
    fontWeight: 800,
    cursor: "pointer",
  },
};
