import React, { useEffect, useState } from "react";
import { io } from "socket.io-client";
import Sidebar from "./components/Sidebar.jsx";
import Header from "./components/Header.jsx";
import LiveOperations from "./pages/LiveOperations.jsx";
import CCTVWall from "./pages/CCTVWall.jsx";
import SignalControl from "./pages/SignalControl.jsx";
import Analytics from "./pages/Analytics.jsx";
import IncidentDispatch from "./pages/IncidentDispatch.jsx";
import DatabaseStats from "./pages/DatabaseStats.jsx";

export default function Dashboard({ apiUrl, session, onSignOut }) {
  const [activePage, setActivePage] = useState("operations");
  const [lanes, setLanes] = useState([]);
  const [connection, setConnection] = useState("connecting");
  const [alert, setAlert] = useState(null);
  const [busyLane, setBusyLane] = useState(null);
  const [resolvingEmergency, setResolvingEmergency] = useState(false);
  const [streamKey, setStreamKey] = useState(Date.now());
  const [visionStatus, setVisionStatus] = useState({
    running: true,
    pid: null,
    streaming: true,
    source: "0",
  });
  const [visionLoading, setVisionLoading] = useState(false);

  const applySnapshot = (snapshot) => {
    if (!snapshot) return;
    if (Array.isArray(snapshot.lanes)) {
      setLanes(snapshot.lanes);
    }
    const emergencyAlert = (snapshot.alerts || []).find(
      (a) => a.alert_type === "EMERGENCY_PRIORITY" || a.severity === "CRITICAL"
    );
    setAlert(emergencyAlert || null);
  };

  const fetchState = async () => {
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
  };

  const fetchVisionStatus = async () => {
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
  };

  useEffect(() => {
    fetchState();
    fetchVisionStatus();

    // Socket.io real-time link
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

    // Periodic sync
    const intervalState = setInterval(fetchState, 3000);
    const intervalVision = setInterval(fetchVisionStatus, 5000);

    return () => {
      socket.disconnect();
      clearInterval(intervalState);
      clearInterval(intervalVision);
    };
  }, [apiUrl, session?.access_token]);

  const sendControl = async (endpoint, body, key) => {
    setBusyLane(key);
    try {
      const res = await fetch(`${apiUrl}${endpoint}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Action failed");
      applySnapshot(data);
    } catch (err) {
      alert(err.message);
    } finally {
      setBusyLane(null);
    }
  };

  const handleStartVisionEngine = async (source) => {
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
      }
    } catch (err) {
      console.error("Start vision failed:", err);
    } finally {
      setVisionLoading(false);
      fetchVisionStatus();
    }
  };

  const handleStopVisionEngine = async () => {
    try {
      setVisionLoading(true);
      const res = await fetch(`${apiUrl}/api/vision-engine/stop`, {
        method: "POST",
        headers: { Authorization: `Bearer ${session?.access_token}` },
      });
      if (res.ok) {
        setVisionStatus((prev) => ({ ...prev, running: false, pid: null, streaming: false }));
      }
    } catch (err) {
      console.error("Stop vision failed:", err);
    } finally {
      setVisionLoading(false);
      fetchVisionStatus();
    }
  };

  const resolveEmergency = async () => {
    if (!alert) return;
    const targetLane =
      lanes.find((l) => l.emergency_detected)?.lane_id || "northbound";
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
        }),
      });
      if (res.ok) {
        setAlert(null);
        fetchState();
      }
    } catch (err) {
      console.error("Resolve error:", err);
    } finally {
      setResolvingEmergency(false);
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
    signals: {
      title: "Lane & Signal Timing Controller",
      subtitle: "NEMA dual-ring phase sequence, editable timing bounds, and safety interlocks",
    },
    analytics: {
      title: "Traffic Intelligence & Historical Analytics",
      subtitle: "MySQL historical density trends, vehicle type distributions, and control logs",
    },
    incidents: {
      title: "Emergency Dispatch & System Alerts",
      subtitle: "Priority vehicle preemption corridor clearance and historical incident audit",
    },
    database: {
      title: "Database Infrastructure & Diagnostics",
      subtitle: "Live inspection of MySQL relational tables, user access permissions, and record volume",
    },
  };

  return (
    <div style={styles.appShell}>
      {/* SIDEBAR NAVIGATION */}
      <Sidebar
        activePage={activePage}
        setActivePage={setActivePage}
        session={session}
        onSignOut={onSignOut}
        alertsCount={alert ? 1 : 0}
      />

      {/* MAIN VIEWPORT */}
      <div style={styles.mainContent}>
        {/* TOP STATUS HEADER */}
        <Header
          pageTitle={pageMeta[activePage]?.title || "Traffic Operations"}
          pageSubtitle={pageMeta[activePage]?.subtitle || ""}
          visionStatus={visionStatus}
          connection={connection}
          activeAlert={alert}
          onResolveEmergency={resolveEmergency}
          resolvingEmergency={resolvingEmergency}
        />

        {/* ACTIVE PAGE CONTENT */}
        <main style={styles.pageBody}>
          {activePage === "operations" && (
            <LiveOperations
              lanes={lanes}
              apiUrl={apiUrl}
              session={session}
              sendControl={sendControl}
              busyLane={busyLane}
              streamKey={streamKey}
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
            />
          )}

          {activePage === "signals" && (
            <SignalControl
              lanes={lanes}
              apiUrl={apiUrl}
              session={session}
              sendControl={sendControl}
              busyLane={busyLane}
            />
          )}

          {activePage === "analytics" && (
            <Analytics apiUrl={apiUrl} session={session} />
          )}

          {activePage === "incidents" && (
            <IncidentDispatch
              apiUrl={apiUrl}
              session={session}
              activeAlert={alert}
              onResolveEmergency={resolveEmergency}
              resolvingEmergency={resolvingEmergency}
            />
          )}

          {activePage === "database" && (
            <DatabaseStats apiUrl={apiUrl} session={session} />
          )}
        </main>
      </div>
    </div>
  );
}

const styles = {
  appShell: {
    display: "flex",
    width: "100%",
    minHeight: "100vh",
    background: "#080e1b",
    color: "#e8eef8",
    fontFamily: "Inter, system-ui, -apple-system, sans-serif",
    overflowX: "hidden",
  },
  mainContent: {
    flex: 1,
    minWidth: 0,
    display: "flex",
    flexDirection: "column",
    background: "#09101d",
  },
  pageBody: {
    flex: 1,
    minHeight: 0,
  },
};
