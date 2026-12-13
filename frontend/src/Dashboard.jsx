import React, { useCallback, useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import Sidebar from "./components/Sidebar.jsx";
import Header from "./components/Header.jsx";
import ToastContainer from "./components/ToastContainer.jsx";
import LiveOperations from "./pages/LiveOperations.jsx";
import CCTVWall from "./pages/CCTVWall.jsx";
import SignalControl from "./pages/SignalControl.jsx";
import Analytics from "./pages/Analytics.jsx";
import IncidentDispatch from "./pages/IncidentDispatch.jsx";
import DatabaseStats from "./pages/DatabaseStats.jsx";
import MapLocations from "./pages/MapLocations.jsx";
import {
  buildDemoAnalytics,
  buildDemoDbStats,
  buildDemoSnapshot,
  createDemoState,
  stepDemoState,
} from "./utils/demoEngine.js";

const PAGE_SHORTCUTS = {
  "1": "operations",
  "2": "cctv",
  "3": "signals",
  "4": "analytics",
  "5": "incidents",
  "6": "database",
  "7": "map",
};
const MAP_ENABLED = true;

export default function Dashboard({ apiUrl, session, onSignOut, theme, onToggleTheme }) {
  const isDemo = Boolean(session?.isDemo);
  const [activePage, setActivePage] = useState("operations");
  const [demoState, setDemoState] = useState(() => (isDemo ? createDemoState() : null));
  const [lanes, setLanes] = useState(() => (isDemo ? createDemoState().lanes : []));
  const [connection, setConnection] = useState(isDemo ? "live" : "connecting");
  const [databaseStatus, setDatabaseStatus] = useState(isDemo ? "simulation" : "checking");
  const [alert, setAlert] = useState(null);
  const [busyLane, setBusyLane] = useState(null);
  const [resolvingEmergency, setResolvingEmergency] = useState(false);
  const [streamKey, setStreamKey] = useState(Date.now());
  const [toasts, setToasts] = useState([]);
  const [visionStatus, setVisionStatus] = useState({
    running: isDemo,
    pid: isDemo ? 4820 : null,
    streaming: isDemo,
    source: "0",
  });
  const [visionLoading, setVisionLoading] = useState(false);
  const toastIdRef = useRef(1);

  const pushToast = useCallback((message, type = "info", title = "") => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev.slice(-3), { id, message, type, title }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const applySnapshot = useCallback((snapshot) => {
    if (!snapshot) return;
    if (Array.isArray(snapshot.lanes)) {
      setLanes(snapshot.lanes);
    }
    const emergencyAlert = (snapshot.alerts || []).find(
      (a) => a.alert_type === "EMERGENCY_PRIORITY" || a.severity === "CRITICAL"
    );
    setAlert(emergencyAlert || null);
  }, []);

  const fetchState = useCallback(async () => {
    if (isDemo) return;
    try {
      const res = await fetch(`${apiUrl}/api/state`, {
        headers: { Authorization: `Bearer ${session?.access_token}` },
      });
      if (res.status === 401) {
        onSignOut();
        return;
      }
      const data = await res.json();
      applySnapshot(data);
      setConnection("live");
    } catch {
      setConnection("offline");
    }
  }, [apiUrl, applySnapshot, isDemo, onSignOut, session?.access_token]);

  const fetchVisionStatus = useCallback(async () => {
    if (isDemo) return;
    try {
      const res = await fetch(`${apiUrl}/api/vision-engine/status`, {
        headers: { Authorization: `Bearer ${session?.access_token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setVisionStatus(data);
      }
    } catch {
      // ignore
    }
  }, [apiUrl, isDemo, session?.access_token]);

  const fetchDatabaseStatus = useCallback(async () => {
    if (isDemo) {
      setDatabaseStatus("simulation");
      return;
    }
    try {
      const response = await fetch(`${apiUrl}/api/health`);
      setDatabaseStatus(response.ok ? "ok" : "unavailable");
    } catch {
      setDatabaseStatus("unavailable");
    }
  }, [apiUrl, isDemo]);

  useEffect(() => {
    if (isDemo) return undefined;
    fetchDatabaseStatus();
    const interval = setInterval(fetchDatabaseStatus, 15000);
    return () => clearInterval(interval);
  }, [fetchDatabaseStatus, isDemo]);

  // Keyboard shortcuts: 1-7 switch tabs, T toggles light/dark mode
  useEffect(() => {
    const onKeyDown = (event) => {
      const tag = event.target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (PAGE_SHORTCUTS[event.key]) {
        setActivePage(PAGE_SHORTCUTS[event.key]);
      } else if (event.key.toLowerCase() === "t") {
        onToggleTheme?.();
        pushToast(
          `Switched to ${theme === "dark" ? "bright white" : "dark"} mode`,
          "info",
          "Display Theme"
        );
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onToggleTheme, pushToast, theme]);

  // Real backend or Demo simulation loop
  useEffect(() => {
    if (isDemo) {
      setConnection("live");
      const timer = setInterval(() => {
        setDemoState((prev) => {
          const next = stepDemoState(prev || createDemoState());
          applySnapshot(buildDemoSnapshot(next));
          return next;
        });
      }, 1000);
      return () => clearInterval(timer);
    }

    fetchState();
    fetchVisionStatus();

    const socket = io(apiUrl || window.location.origin, {
      transports: ["websocket", "polling"],
      auth: { token: session?.access_token },
    });

    socket.on("connect", () => setConnection("live"));
    socket.on("disconnect", () => setConnection("polling"));
    socket.on("traffic_data_stream", (payload) => applySnapshot(payload));
    socket.on("system_alert", (newAlert) => {
      if (newAlert.severity === "CRITICAL" || newAlert.alert_type === "EMERGENCY_PRIORITY") {
        setAlert(newAlert);
      }
    });
    socket.on("emergency_resolved", () => {
      setAlert(null);
      fetchState();
    });

    const intervalState = setInterval(fetchState, 3000);
    const intervalVision = setInterval(fetchVisionStatus, 5000);

    return () => {
      socket.disconnect();
      clearInterval(intervalState);
      clearInterval(intervalVision);
    };
  }, [apiUrl, applySnapshot, fetchState, fetchVisionStatus, isDemo, session?.access_token]);

  const sendControl = async (endpoint, body, key) => {
    const isOverride = endpoint === "/api/manual-override";
    const isRelease = endpoint === "/api/release-override";
    if (
      (isOverride || isRelease)
      && !window.confirm(
        isOverride
          ? `Confirm setting ${body.lane_id} to ${body.signal_state}? This changes software state only; no physical controller is connected.`
          : "Confirm releasing all software overrides and returning to adaptive control?"
      )
    ) {
      return;
    }
    const confirmedBody = isOverride || isRelease
      ? { ...body, operator_confirmed: true }
      : body;

    if (isDemo) {
      if (endpoint === "/api/manual-override") {
        setDemoState((prev) => {
          const next = structuredClone(prev);
          const nowIso = new Date().toISOString();
          next.lanes.forEach((lane) => {
            if (lane.lane_id === confirmedBody.lane_id) {
              lane.signal_state = confirmedBody.signal_state;
              lane.control_mode = "MANUAL_OVERRIDE";
            } else if (confirmedBody.signal_state === "GREEN") {
              lane.signal_state = "RED";
              lane.control_mode = "MANUAL_OVERRIDE";
            }
          });
          next.totalSignalChanges += 1;
          next.signalLogs.unshift({
            signal_log_id: next.nextLogId++,
            lane_id: confirmedBody.lane_id,
            signal_state: confirmedBody.signal_state,
            green_time_seconds: 30,
            control_mode: "MANUAL_OVERRIDE",
            changed_by: session?.user?.username || "Demo Commander",
            changed_at: nowIso,
          });
          next.signalLogs = next.signalLogs.slice(0, 15);
          applySnapshot(buildDemoSnapshot(next));
          return next;
        });
        pushToast(
          `${confirmedBody.lane_id.toUpperCase()} forced to ${confirmedBody.signal_state}`,
          confirmedBody.signal_state === "GREEN" ? "success" : "warning",
          "Manual Override"
        );
      } else if (endpoint === "/api/release-override") {
        setDemoState((prev) => {
          const next = structuredClone(prev);
          next.lanes.forEach((lane) => {
            lane.control_mode = "AI_ADAPTIVE";
          });
          next.phaseRemaining = 2;
          applySnapshot(buildDemoSnapshot(next));
          return next;
        });
        pushToast("AI Adaptive signal controller resumed across all lanes.", "success", "AI Mode Active");
      }
      return;
    }

    setBusyLane(key);
    try {
      const res = await fetch(`${apiUrl}${endpoint}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify(confirmedBody),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Action failed");
      applySnapshot(data);
      pushToast(
        endpoint === "/api/release-override"
          ? "AI Adaptive mode restored."
          : `${body.lane_id?.toUpperCase() || "Signal"} updated to ${body.signal_state}.`,
        "success",
        "Signal Updated"
      );
    } catch (err) {
      pushToast(err.message || "Control command failed.", "error", "Control Error");
    } finally {
      setBusyLane(null);
    }
  };

  const handleStartVisionEngine = async (source) => {
    if (isDemo) {
      setVisionStatus({ running: true, pid: 4820, streaming: true, source: "demo" });
      setStreamKey(Date.now());
      pushToast("YOLOv8 perception pipeline started in demo mode.", "success", "Vision Engine");
      return;
    }
    try {
      setVisionLoading(true);
      const body = typeof source === "object" && source !== null
        ? { sources: source }
        : { source: source || "0" };
      const res = await fetch(`${apiUrl}/api/vision-engine/start`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (res.ok) {
        setVisionStatus((prev) => ({ ...prev, running: true, pid: data.pid, source: data.source }));
        setStreamKey(Date.now());
        pushToast("YOLOv8 vision engine started.", "success", "Vision Engine");
      } else {
        throw new Error(data.error || "Could not start vision engine.");
      }
    } catch (err) {
      pushToast(err.message || "Start vision failed.", "error", "Vision Engine");
    } finally {
      setVisionLoading(false);
      fetchVisionStatus();
    }
  };

  const handleStopVisionEngine = async () => {
    if (isDemo) {
      setVisionStatus((prev) => ({ ...prev, running: false, pid: null, streaming: false }));
      pushToast("YOLOv8 perception pipeline paused.", "warning", "Vision Engine");
      return;
    }
    try {
      setVisionLoading(true);
      const res = await fetch(`${apiUrl}/api/vision-engine/stop`, {
        method: "POST",
        headers: { Authorization: `Bearer ${session?.access_token}` },
      });
      if (res.ok) {
        setVisionStatus((prev) => ({ ...prev, running: false, pid: null, streaming: false }));
        pushToast("Vision engine stopped.", "warning", "Vision Engine");
      }
    } catch (err) {
      pushToast(err.message || "Stop vision failed.", "error", "Vision Engine");
    } finally {
      setVisionLoading(false);
      fetchVisionStatus();
    }
  };

  const resolveEmergency = async () => {
    if (!alert) return;
    if (!window.confirm("Confirm clearing this software emergency-priority state? No physical signal controller is connected.")) {
      return;
    }
    const targetLane =
      lanes.find((l) => l.emergency_detected)?.lane_id || "northbound";

    if (isDemo) {
      setDemoState((prev) => {
        const next = structuredClone(prev);
        const nowIso = new Date().toISOString();
        next.lanes.forEach((l) => {
          l.emergency_detected = false;
          l.control_mode = "AI_ADAPTIVE";
        });
        next.alerts.forEach((a) => {
          if (!a.resolved_at) a.resolved_at = nowIso;
        });
        applySnapshot(buildDemoSnapshot(next));
        return next;
      });
      setAlert(null);
      pushToast("Priority preemption cleared. AI adaptive flow restored.", "success", "Emergency Cleared");
      return;
    }

    try {
      setResolvingEmergency(true);
      const res = await fetch(`${apiUrl}/api/emergency-resolution`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({
          intersection_id: "demo-junction",
          lane_id: targetLane,
          force: true,
          operator_confirmed: true,
        }),
      });
      if (res.ok) {
        setAlert(null);
        fetchState();
        pushToast("Emergency preemption cleared.", "success", "Corridor Restored");
      }
    } catch (err) {
      pushToast(err.message || "Resolve failed.", "error", "Emergency Error");
    } finally {
      setResolvingEmergency(false);
    }
  };

  const demoHandlers = isDemo
    ? {
        simulateEmergency: (dispatchEvent) => {
          const laneId = dispatchEvent.approach_direction;
          const vehicleClass = dispatchEvent.unit_type;
          setDemoState((prev) => {
            const next = structuredClone(prev);
            const nowIso = new Date().toISOString();
            next.lanes.forEach((l, idx) => {
              if (l.lane_id === laneId) {
                l.signal_state = "GREEN";
                l.emergency_detected = true;
                l.control_mode = "EMERGENCY_PREEMPTION";
                next.activeIndex = idx;
              } else {
                l.signal_state = "RED";
                l.emergency_detected = false;
                l.control_mode = "EMERGENCY_PREEMPTION";
              }
            });
            next.totalEmergencyEvents += 1;
            next.alerts.unshift({
              alert_id: next.nextAlertId++,
              severity: "CRITICAL",
              alert_type: "EMERGENCY_PRIORITY",
              message: `${vehicleClass.toUpperCase()} priority corridor active on ${laneId.toUpperCase()} · ETA ${dispatchEvent.eta_seconds}s · incident ${dispatchEvent.incident_id}.`,
              created_at: nowIso,
              resolved_at: null,
            });
            applySnapshot(buildDemoSnapshot(next));
            return next;
          });
          pushToast(
            `${vehicleClass.toUpperCase()} corridor green-locked on ${laneId.toUpperCase()}`,
            "error",
            "Emergency Preemption"
          );
        },
        updateLaneConfig: (laneId, cfg) => {
          setDemoState((prev) => {
            const next = structuredClone(prev);
            const target = next.lanes.find((l) => l.lane_id === laneId);
            if (target) {
              target.capacity = Number(cfg.capacity);
              target.min_green_seconds = Number(cfg.min_green_seconds);
              target.max_green_seconds = Number(cfg.max_green_seconds);
            }
            applySnapshot(buildDemoSnapshot(next));
            return next;
          });
          pushToast(`Saved ${laneId} timing bounds.`, "success", "Lane Config");
        },
        getAnalytics: () => buildDemoAnalytics(demoState),
        getAlerts: () => ({
          alerts: demoState?.alerts || [],
          emergencies: [],
        }),
        getDbStats: () => buildDemoDbStats(demoState, session),
      }
    : null;

  const confirmDispatchEvent = async (dispatchEvent) => {
    if (dispatchEvent.clear_event) return;
    const confirmed = window.confirm(
      `Confirm software-only priority simulation for incident ${dispatchEvent.incident_id} ` +
      `(${dispatchEvent.unit_type} on ${dispatchEvent.approach_direction})? ` +
      "This will not control physical signals."
    );
    if (!confirmed) return;

    if (isDemo) {
      demoHandlers?.simulateEmergency(dispatchEvent);
      return;
    }

    try {
      const response = await fetch(`${apiUrl}/api/emergency/simulate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({
          intersection_id: dispatchEvent.intersection_id,
          lane_id: dispatchEvent.approach_direction,
          vehicle_class: dispatchEvent.unit_type,
          operator_confirmed: true,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not simulate this dispatch event.");
      pushToast(data.message, "warning", "Confirmed Software Simulation");
      fetchState();
    } catch (error) {
      pushToast(error.message || "Could not simulate this dispatch event.", "error", "Dispatch Review");
    }
  };

  const pageMeta = {
    operations: {
      title: "Live Operations & Junction Monitoring",
      subtitle: "Real-time intersection telemetry, phase transitions, and individual approach cameras",
    },
    cctv: {
      title: "CCTV Multi-Camera Wall & AI Perception",
      subtitle: "4-camera quad grid surveillance, focused zoom streams, and YOLOv8 perception pipeline",
    },
    map: {
      title: "Map & Camera Locations",
      subtitle: "Signal status, geolocated camera feeds, and direct map navigation",
    },
    signals: {
      title: "Lane & Signal Timing Controller",
      subtitle: "Four-approach signal sequence, editable timings, and software overrides",
    },
    analytics: {
      title: "Traffic Intelligence & Historical Analytics",
      subtitle: "Historical density trends, vehicle type distributions, and signal transition audit logs",
    },
    incidents: {
      title: isDemo ? "Emergency Simulation & System Alerts" : "Incident History & System Alerts",
      subtitle: isDemo
        ? "Test emergency priority behavior and review system alerts"
        : "Review system alerts and recorded emergency events",
    },
    database: {
      title: "Database Infrastructure & Diagnostics",
      subtitle: "Live inspection of relational tables, user access permissions, and record volume",
    },
  };

  return (
    <div style={styles.appShell}>
      <Sidebar
        activePage={activePage}
        setActivePage={setActivePage}
        session={session}
        onSignOut={onSignOut}
        alertsCount={alert ? 1 : 0}
        theme={theme}
        onToggleTheme={onToggleTheme}
        connection={connection}
        mapEnabled={MAP_ENABLED}
      />

      <div style={styles.mainContent}>
        <Header
          pageTitle={pageMeta[activePage]?.title || "Traffic Operations"}
          pageSubtitle={pageMeta[activePage]?.subtitle || ""}
          visionStatus={visionStatus}
          connection={connection}
          activeAlert={alert}
          onResolveEmergency={resolveEmergency}
          resolvingEmergency={resolvingEmergency}
          isDemo={isDemo}
          databaseStatus={databaseStatus}
        />

        <main key={activePage} className="page-fade-in" style={styles.pageBody}>
          {activePage === "operations" && (
            <LiveOperations
              lanes={lanes}
              apiUrl={apiUrl}
              session={session}
              sendControl={sendControl}
              busyLane={busyLane}
              streamKey={streamKey}
              isDemo={isDemo}
              phaseRemaining={demoState?.phaseRemaining}
              visionStatus={visionStatus}
            />
          )}

          {activePage === "cctv" && (
            <CCTVWall
              lanes={lanes}
              apiUrl={apiUrl}
              session={session}
              visionStatus={visionStatus}
              handleStartVisionEngine={handleStartVisionEngine}
              handleStopVisionEngine={handleStopVisionEngine}
              visionLoading={visionLoading}
              isDemo={isDemo}
              onToast={pushToast}
            />
          )}

          {activePage === "map" && MAP_ENABLED && (
            <MapLocations
              apiUrl={apiUrl}
              session={session}
              lanes={lanes}
              isDemo={isDemo}
              visionStatus={visionStatus}
              onOpenCctv={() => setActivePage("cctv")}
            />
          )}

          {activePage === "signals" && (
            <SignalControl
              lanes={lanes}
              apiUrl={apiUrl}
              session={session}
              sendControl={sendControl}
              busyLane={busyLane}
              isDemo={isDemo}
              demoHandlers={demoHandlers}
              onConfirmDispatchEvent={confirmDispatchEvent}
            />
          )}

          {activePage === "analytics" && (
            <Analytics
              apiUrl={apiUrl}
              session={session}
              isDemo={isDemo}
              demoHandlers={demoHandlers}
            />
          )}

          {activePage === "incidents" && (
            <IncidentDispatch
              apiUrl={apiUrl}
              session={session}
              activeAlert={alert}
              onResolveEmergency={resolveEmergency}
              resolvingEmergency={resolvingEmergency}
              onConfirmDispatchEvent={confirmDispatchEvent}
              isDemo={isDemo}
              demoHandlers={demoHandlers}
            />
          )}

          {activePage === "database" && (
            <DatabaseStats
              apiUrl={apiUrl}
              session={session}
              isDemo={isDemo}
              demoHandlers={demoHandlers}
            />
          )}
        </main>
      </div>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

const styles = {
  appShell: {
    display: "flex",
    width: "100%",
    minHeight: "100vh",
    background: "var(--bg-app)",
    color: "var(--text-app)",
    fontFamily: "Inter, system-ui, -apple-system, sans-serif",
    overflowX: "hidden",
    transition: "background-color 0.2s ease, color 0.2s ease",
  },
  mainContent: {
    flex: 1,
    minWidth: 0,
    display: "flex",
    flexDirection: "column",
    background: "var(--bg-main)",
    transition: "background-color 0.2s ease",
  },
  pageBody: {
    flex: 1,
    minHeight: 0,
    display: "flex",
    flexDirection: "column",
  },
};
