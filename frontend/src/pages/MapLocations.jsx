import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { IconCamera, IconGlobe, IconMapPin } from "../components/Icons.jsx";

const DEMO_LOCATIONS_KEY = "traffic-map-demo-locations";
const DEMO_LANES = ["northbound", "southbound", "eastbound", "westbound"];
const EXAMPLE_INTERSECTION_COORDINATES = { latitude: 31.5204, longitude: 74.3587 };

function hasCoordinates(location) {
  return location?.latitude !== null
    && location?.latitude !== undefined
    && location?.longitude !== null
    && location?.longitude !== undefined
    && Number.isFinite(Number(location.latitude))
    && Number.isFinite(Number(location.longitude));
}

function mapsLink(location) {
  if (!hasCoordinates(location)) return null;
  const query = `${location.latitude},${location.longitude}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function signalColor(state) {
  if (state === "GREEN") return "#16a36a";
  if (state === "YELLOW") return "#e6a123";
  return "#e34954";
}

export default function MapLocations({
  apiUrl,
  session,
  lanes = [],
  isDemo = false,
  visionStatus,
  onOpenCctv,
}) {
  const mapElementRef = useRef(null);
  const mapRef = useRef(null);
  const markerLayerRef = useRef(null);
  const markerRefs = useRef([]);
  const placementRef = useRef(null);
  const saveLocationRef = useRef(null);
  const [mapReady, setMapReady] = useState(false);
  const [locations, setLocations] = useState({ intersections: [], cameras: [] });
  const [selectedIntersectionId, setSelectedIntersectionId] = useState("");
  const [selectedCameraId, setSelectedCameraId] = useState("");
  const [placement, setPlacement] = useState(null);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const selectedIntersection = locations.intersections.find(
    (item) => item.intersection_id === selectedIntersectionId
  );
  const laneById = useMemo(
    () => new Map(lanes.map((lane) => [lane.lane_id, lane])),
    [lanes]
  );

  const refreshLocations = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      if (isDemo) {
        let saved = {};
        try {
          saved = JSON.parse(localStorage.getItem(DEMO_LOCATIONS_KEY) || "{}");
        } catch {
          saved = {};
        }
        setLocations({
          intersections: [{
            intersection_id: "demo-junction",
            name: "Demo Junction",
            ...EXAMPLE_INTERSECTION_COORDINATES,
            ...(saved.intersection || {}),
          }],
          cameras: DEMO_LANES.map((laneId) => ({
            camera_id: `cam-${laneId}`,
            lane_id: laneId,
            intersection_id: "demo-junction",
            source_uri: "demo",
            is_active: true,
            ...(saved.cameras?.[laneId] || {}),
          })),
        });
        setSelectedIntersectionId("demo-junction");
        return;
      }

      const response = await fetch(`${apiUrl}/api/map/locations`, {
        headers: { Authorization: `Bearer ${session?.access_token}` },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load map locations.");
      setLocations({
        intersections: data.intersections || [],
        cameras: data.cameras || [],
      });
      setSelectedIntersectionId((current) =>
        data.intersections?.some((item) => item.intersection_id === current)
          ? current
          : data.intersections?.[0]?.intersection_id || ""
      );
    } catch (loadError) {
      setError(loadError.message || "Could not load map locations.");
    } finally {
      setLoading(false);
    }
  }, [apiUrl, isDemo, session?.access_token]);

  useEffect(() => {
    refreshLocations();
  }, [refreshLocations]);

  useEffect(() => {
    placementRef.current = placement;
  }, [placement]);

  useEffect(() => {
    if (!mapElementRef.current || mapRef.current) return undefined;
    const map = L.map(mapElementRef.current, { scrollWheelZoom: true }).setView([20, 0], 2);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    markerLayerRef.current = L.layerGroup().addTo(map);
    map.on("click", (event) => {
      const target = placementRef.current;
      if (target) {
        saveLocationRef.current?.(target, {
          latitude: event.latlng.lat,
          longitude: event.latlng.lng,
        });
      }
    });
    mapRef.current = map;
    setMapReady(true);
    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 0);
    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      markerLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapReady || !markerLayerRef.current) return;
    markerLayerRef.current.clearLayers();
    markerRefs.current = [];

    locations.intersections.filter(hasCoordinates).forEach((intersection) => {
      const activeLane = lanes.find(
        (lane) => lane.intersection_id === intersection.intersection_id && lane.signal_state === "GREEN"
      );
      const marker = L.circleMarker(
        [Number(intersection.latitude), Number(intersection.longitude)],
        { radius: 11, color: "#fff", weight: 2, fillColor: signalColor(activeLane?.signal_state), fillOpacity: 1 }
      ).bindTooltip(`${intersection.name} · ${activeLane ? `${activeLane.lane_id} GREEN` : "No active green phase"}`);
      marker.on("click", () => setSelectedIntersectionId(intersection.intersection_id));
      marker.addTo(markerLayerRef.current);
      markerRefs.current.push({ marker, targetType: "intersection", id: intersection.intersection_id });
    });

    locations.cameras.filter(hasCoordinates).forEach((camera) => {
      const lane = laneById.get(camera.lane_id);
      const marker = L.circleMarker(
        [Number(camera.latitude), Number(camera.longitude)],
        { radius: 8, color: "#fff", weight: 2, fillColor: "#2878d0", fillOpacity: 1 }
      ).bindTooltip(`${camera.lane_id} camera · ${lane?.signal_state || "OFFLINE"}`);
      marker.on("click", () => {
        setSelectedIntersectionId(camera.intersection_id);
        setSelectedCameraId(camera.camera_id);
      });
      marker.addTo(markerLayerRef.current);
      markerRefs.current.push({ marker, targetType: "camera", id: camera.camera_id });
    });
  }, [laneById, lanes, locations.cameras, locations.intersections, mapReady]);

  useEffect(() => {
    if (!mapReady || !selectedIntersection || !hasCoordinates(selectedIntersection)) return;
    mapRef.current?.setView(
      [Number(selectedIntersection.latitude), Number(selectedIntersection.longitude)],
      16
    );
  }, [mapReady, selectedIntersection]);

  const saveLocation = async (target, coordinates) => {
    setError("");
    const updated = {
      latitude: Number(coordinates.latitude.toFixed(7)),
      longitude: Number(coordinates.longitude.toFixed(7)),
    };
    try {
      if (isDemo) {
        let saved = {};
        try {
          saved = JSON.parse(localStorage.getItem(DEMO_LOCATIONS_KEY) || "{}");
        } catch {
          saved = {};
        }
        if (target.target_type === "intersection") {
          saved.intersection = updated;
          setLocations((current) => ({
            ...current,
            intersections: current.intersections.map((item) =>
              item.intersection_id === target.intersection_id ? { ...item, ...updated } : item
            ),
          }));
        } else {
          saved.cameras = { ...saved.cameras, [target.lane_id]: updated };
          setLocations((current) => ({
            ...current,
            cameras: current.cameras.map((item) =>
              item.lane_id === target.lane_id ? { ...item, ...updated } : item
            ),
          }));
        }
        localStorage.setItem(DEMO_LOCATIONS_KEY, JSON.stringify(saved));
      } else {
        const response = await fetch(`${apiUrl}/api/map/locations`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session?.access_token}`,
          },
          body: JSON.stringify({ ...target, ...updated }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not save this map pin.");
        await refreshLocations();
      }
      setPlacement(null);
      if (target.target_type === "camera") {
        const camera = locations.cameras.find((item) => item.lane_id === target.lane_id);
        if (camera) setSelectedCameraId(camera.camera_id);
      }
    } catch (saveError) {
      setError(saveError.message || "Could not save this map pin.");
    }
  };
  saveLocationRef.current = saveLocation;

  const searchLocation = async () => {
    const address = query.trim();
    if (!address || !mapRef.current) return;
    setSearching(true);
    setError("");
    try {
      const url = new URL("https://nominatim.openstreetmap.org/search");
      url.search = new URLSearchParams({ q: address, format: "jsonv2", limit: "1" });
      const response = await fetch(url);
      if (!response.ok) throw new Error("Place search is unavailable. Try using the map or your location.");
      const results = await response.json();
      if (!results.length) throw new Error("No matching place found. Try a more specific address.");
      mapRef.current.setView([Number(results[0].lat), Number(results[0].lon)], 16);
    } catch (searchError) {
      setError(searchError.message || "Could not search for that place.");
    } finally {
      setSearching(false);
    }
  };

  const centerOnCurrentLocation = () => {
    if (!navigator.geolocation) {
      setError("This browser does not support location access.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => mapRef.current?.setView([coords.latitude, coords.longitude], 16),
      () => setError("Location access was denied or unavailable.")
    );
  };

  const openMapsUrl = mapsLink(selectedIntersection);

  return (
    <div style={styles.page}>
      <section style={styles.toolbar}>
        <div>
          <span style={styles.eyebrow}>GEOSPATIAL MONITORING</span>
          <h3 style={styles.title}>Intersections & Camera Locations</h3>
          <p style={styles.subtitle}>Free OpenStreetMap view, saved camera pins, and optional Google Maps navigation.</p>
        </div>
        <div style={styles.actions}>
          <select
            value={selectedIntersectionId}
            onChange={(event) => setSelectedIntersectionId(event.target.value)}
            style={styles.select}
            aria-label="Select intersection"
          >
            {locations.intersections.map((intersection) => (
              <option key={intersection.intersection_id} value={intersection.intersection_id}>
                {intersection.name}
              </option>
            ))}
          </select>
          <a
            href={openMapsUrl || undefined}
            target="_blank"
            rel="noreferrer"
            aria-disabled={!openMapsUrl}
            style={{ ...styles.actionButton, opacity: openMapsUrl ? 1 : 0.5, pointerEvents: openMapsUrl ? "auto" : "none" }}
          >
            <IconGlobe size={15} /> Open in Google Maps
          </a>
        </div>
      </section>

      {error && <div role="alert" style={styles.error}>{error}</div>}

      <section className="map-locations-content" style={styles.content}>
        <div style={styles.mapCard}>
          <div style={styles.mapTools}>
            <form
              style={styles.searchForm}
              onSubmit={(event) => {
                event.preventDefault();
                searchLocation();
              }}
            >
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search an address or intersection"
                style={styles.input}
              />
              <button type="submit" style={styles.secondaryButton} disabled={!mapReady || searching}>
                {searching ? "Searching…" : "Find"}
              </button>
            </form>
            <button type="button" onClick={centerOnCurrentLocation} style={styles.secondaryButton} disabled={!mapReady}>
              Use my location
            </button>
          </div>
          <div style={styles.mapCanvas} ref={mapElementRef} aria-label="OpenStreetMap" />
          <div style={styles.mapLegend}>
            <span><i style={{ ...styles.dot, background: "#16a36a" }} />Green signal</span>
            <span><i style={{ ...styles.dot, background: "#e6a123" }} />Yellow / transition</span>
            <span><i style={{ ...styles.dot, background: "#e34954" }} />Red / stopped</span>
            <span><i style={{ ...styles.dot, background: "#2878d0" }} />Camera</span>
            <span>Map data © OpenStreetMap contributors</span>
          </div>
        </div>

        <aside style={styles.sidePanel}>
          <section style={styles.card}>
            <div style={styles.cardHeader}>
              <IconMapPin size={17} />
              <strong>{selectedIntersection?.name || "Intersection"}</strong>
            </div>
            <p style={styles.helpText}>
              {placement?.target_type === "intersection"
                ? "Click the map to pin this intersection."
                : hasCoordinates(selectedIntersection)
                  ? `${Number(selectedIntersection.latitude).toFixed(6)}, ${Number(selectedIntersection.longitude).toFixed(6)}`
                  : "No map pin saved. Search for the intersection or use your location, then place the pin."}
            </p>
            <button
              type="button"
              onClick={() => {
                if (!selectedIntersectionId) return;
                setPlacement({ target_type: "intersection", intersection_id: selectedIntersectionId });
              }}
              style={styles.primaryButton}
              disabled={!selectedIntersectionId || !mapReady}
            >
              <IconMapPin size={14} /> Place / move intersection pin
            </button>
            {lanes
              .filter((lane) => lane.intersection_id === selectedIntersectionId)
              .map((lane) => (
                <div key={lane.lane_id} style={styles.signalRow}>
                  <span>{lane.lane_id}</span>
                  <span style={{ ...styles.signalBadge, color: signalColor(lane.signal_state) }}>
                    {lane.signal_state || "RED"} · {lane.vehicle_count ?? 0} vehicles
                  </span>
                </div>
              ))}
          </section>

          <section style={styles.card}>
            <div style={styles.cardHeader}>
              <IconCamera size={17} />
              <strong>Camera pins & feeds</strong>
            </div>
            {loading ? (
              <p style={styles.helpText}>Loading camera locations…</p>
            ) : locations.cameras.length === 0 ? (
              <p style={styles.helpText}>No cameras are registered for this intersection.</p>
            ) : (
              locations.cameras
                .filter((camera) => camera.intersection_id === selectedIntersectionId)
                .map((camera) => {
                  const lane = laneById.get(camera.lane_id);
                  const isSelected = selectedCameraId === camera.camera_id;
                  const hasFeed = Array.isArray(visionStatus?.streaming_lanes)
                    ? visionStatus.streaming_lanes.includes(camera.lane_id)
                    : Boolean(visionStatus?.streaming);
                  const sourceType = visionStatus?.source_types?.[camera.lane_id];
                  const feedLabel = sourceType === "replay" ? "Video replay" : "Live camera";
                  return (
                    <div key={camera.camera_id} style={styles.cameraRow}>
                      <button
                        type="button"
                        onClick={() => setSelectedCameraId(camera.camera_id)}
                        style={styles.cameraSelect}
                      >
                        <span style={styles.cameraName}>{camera.lane_id}</span>
                        <span style={{ ...styles.signalBadge, color: signalColor(lane?.signal_state) }}>
                          {lane?.signal_state || "OFFLINE"}
                        </span>
                        {hasCoordinates(camera) && (
                          <span style={styles.coordinateText}>
                            {Number(camera.latitude).toFixed(5)}, {Number(camera.longitude).toFixed(5)}
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCameraId(camera.camera_id);
                          setPlacement({ target_type: "camera", lane_id: camera.lane_id });
                        }}
                        style={styles.pinButton}
                        disabled={!mapReady}
                      >
                        {hasCoordinates(camera) ? "Move pin" : "Place pin"}
                      </button>
                      {isSelected && (
                        <div style={styles.preview}>
                          {isDemo ? (
                            <div style={styles.previewFallback}>Demo mode does not provide camera video.</div>
                          ) : !hasFeed ? (
                            <div style={styles.previewFallback}>No camera frames available. Start the vision engine from the CCTV page.</div>
                          ) : (
                            <img
                              src={`${apiUrl}/api/camera/stream?lane_id=${camera.lane_id}&token=${session?.access_token}`}
                              alt={`${camera.lane_id} ${feedLabel.toLowerCase()}`}
                              style={styles.previewImage}
                            />
                          )}
                          <div style={styles.previewFooter}>
                            <span>{isDemo ? "Simulation" : hasFeed ? feedLabel : "Feed offline"}</span>
                            <button type="button" onClick={onOpenCctv} style={styles.linkButton}>Open CCTV wall</button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
            )}
          </section>
          {placement && (
            <div role="status" style={styles.placementNotice}>
              Click the map to set the {placement.target_type === "intersection" ? "intersection" : `${placement.lane_id} camera`} location.
              <button type="button" onClick={() => setPlacement(null)} style={styles.cancelButton}>Cancel</button>
            </div>
          )}
        </aside>
      </section>
    </div>
  );
}

const styles = {
  page: { flex: 1, minHeight: 0, padding: "18px 24px 24px", display: "flex", flexDirection: "column", gap: 14, overflowY: "auto", color: "var(--text-app)" },
  toolbar: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" },
  eyebrow: { color: "var(--text-accent)", fontSize: 10, fontWeight: 800, letterSpacing: 1 },
  title: { margin: "4px 0", color: "var(--text-strong)", fontSize: 20 },
  subtitle: { margin: 0, color: "var(--text-sub)", fontSize: 12 },
  actions: { display: "flex", gap: 8, flexWrap: "wrap" },
  select: { minWidth: 180, padding: "9px 10px", borderRadius: 8, border: "1px solid var(--border-input)", background: "var(--bg-input)", color: "var(--text-strong)" },
  actionButton: { display: "inline-flex", alignItems: "center", gap: 7, padding: "9px 12px", borderRadius: 8, border: "1px solid var(--border-btn)", background: "var(--bg-action-btn)", color: "var(--text-btn-action)", textDecoration: "none", fontSize: 12, fontWeight: 700 },
  error: { padding: "10px 12px", borderRadius: 8, background: "var(--red-bg)", color: "var(--red-text)", fontSize: 12 },
  content: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(300px, 360px)", gap: 14, alignItems: "start" },
  mapCard: { minWidth: 0, background: "var(--bg-card)", border: "1px solid var(--border-card)", borderRadius: 12, padding: 12, boxShadow: "var(--shadow-card)" },
  mapTools: { display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 10, flexWrap: "wrap" },
  searchForm: { display: "flex", flex: "1 1 300px", gap: 8 },
  input: { flex: 1, minWidth: 130, padding: "9px 10px", borderRadius: 8, border: "1px solid var(--border-input)", background: "var(--bg-input)", color: "var(--text-strong)" },
  secondaryButton: { padding: "8px 11px", borderRadius: 8, border: "1px solid var(--border-btn)", background: "var(--bg-action-btn)", color: "var(--text-btn-action)", fontSize: 11, fontWeight: 700, cursor: "pointer" },
  mapCanvas: { width: "100%", height: "min(68vh, 680px)", minHeight: 420, borderRadius: 8, background: "var(--bg-card-inner)" },
  mapLegend: { display: "flex", gap: 14, flexWrap: "wrap", marginTop: 10, color: "var(--text-sub)", fontSize: 10 },
  dot: { display: "inline-block", width: 8, height: 8, borderRadius: "50%", marginRight: 5 },
  sidePanel: { display: "grid", gap: 12 },
  card: { padding: 13, borderRadius: 10, border: "1px solid var(--border-card)", background: "var(--bg-card)", boxShadow: "var(--shadow-card)" },
  cardHeader: { display: "flex", alignItems: "center", gap: 8, color: "var(--text-accent)", fontSize: 13 },
  helpText: { margin: "8px 0", color: "var(--text-sub)", fontSize: 11, lineHeight: 1.5 },
  primaryButton: { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, width: "100%", padding: "9px 10px", borderRadius: 8, border: "1px solid var(--border-btn-alt)", background: "var(--bg-action-btn)", color: "var(--text-btn-action)", fontSize: 11, fontWeight: 750, cursor: "pointer" },
  signalRow: { display: "flex", justifyContent: "space-between", gap: 8, paddingTop: 8, marginTop: 8, borderTop: "1px solid var(--border-divider)", color: "var(--text-body)", fontSize: 11, textTransform: "capitalize" },
  signalBadge: { fontSize: 10, fontWeight: 800, textTransform: "uppercase" },
  cameraRow: { paddingTop: 9, marginTop: 9, borderTop: "1px solid var(--border-divider)" },
  cameraSelect: { display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", gap: 6, padding: 0, border: 0, background: "transparent", color: "var(--text-body)", textAlign: "left", cursor: "pointer", flexWrap: "wrap" },
  cameraName: { textTransform: "capitalize", fontWeight: 750 },
  coordinateText: { width: "100%", color: "var(--text-muted)", fontSize: 10 },
  pinButton: { marginTop: 7, padding: "5px 8px", borderRadius: 6, border: "1px solid var(--border-btn)", background: "var(--bg-action-btn)", color: "var(--text-btn-action)", fontSize: 10, cursor: "pointer" },
  preview: { marginTop: 9, overflow: "hidden", borderRadius: 8, border: "1px solid var(--border-card-inner)" },
  previewImage: { display: "block", width: "100%", aspectRatio: "16 / 9", objectFit: "cover", background: "#050b14" },
  previewFallback: { display: "grid", placeItems: "center", aspectRatio: "16 / 9", padding: 12, background: "var(--bg-camera-frame)", color: "var(--text-muted)", fontSize: 11, textAlign: "center" },
  previewFooter: { display: "flex", justifyContent: "space-between", gap: 6, padding: "7px 8px", color: "var(--text-sub)", fontSize: 10 },
  linkButton: { padding: 0, border: 0, background: "transparent", color: "var(--text-accent)", cursor: "pointer", fontSize: 10, fontWeight: 700 },
  placementNotice: { padding: 10, borderRadius: 8, background: "var(--blue-bg-med)", color: "var(--text-body)", fontSize: 11, lineHeight: 1.5 },
  cancelButton: { marginLeft: 8, border: 0, background: "transparent", color: "var(--text-accent)", cursor: "pointer", fontWeight: 700 },
};
