# AI-Based Traffic Control System

## Components

- `app.py` — Flask REST API, JWT login, MySQL persistence, Socket.IO updates, AI signal timing, and manual overrides.
- `vision_engine.py` — YOLO/OpenCV lane ROI counting; sends lane metrics to the API.
- `sumo_traci.py` — optional SUMO TraCI lane-count source.
- `frontend/` — Vite/React operator dashboard.
- `schema.sql` — MySQL schema.

This is a reference implementation, not a certified traffic-signal controller. It does not directly operate physical signal hardware. Validate signal phases, interlocks, timing constraints, model accuracy, and jurisdiction-specific requirements before any field deployment.

## Quick Start (Full Local Stack)

Prerequisites: Docker Desktop, Python 3.10+, and Node.js 20.19+ or 22.12+.

1. Create a local environment file without overwriting an existing one:

   ```sh
   test -e .env || cp .env.example .env
   ```

   If `.env` already exists, preserve it and add any missing settings from `.env.example`. For the Compose database profile, set `DB_PORT=3307` and local-only values for `DB_PASSWORD`, `MYSQL_ROOT_PASSWORD`, `JWT_SECRET_KEY`, and `DISPATCH_WEBHOOK_SECRET`; the smoke test requires the webhook secret. The checked-in values are development placeholders only; never expose them beyond your machine or commit/share `.env`. The Lahore coordinates are an example; change them to the real junction before operational use.

2. Start the local database, media relay, MQTT broker, and MP4 replay publisher:

   ```sh
   docker compose --profile database --profile replay up -d --wait
   ```

   The database is published on loopback port `3307`; media ingest and MQTT are loopback-only by default. Mosquitto allows anonymous connections only on loopback for local development.

3. Install Python dependencies and initialize the database:

   ```sh
   python3.11 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   python init_db.py
   flask --app app create-user
   ```

   `init_db.py` seeds a missing junction pin from `.env` and preserves an already-complete coordinate pair. It also maps seeded camera-index entries to configured local replay files when those files exist. The example defaults to Lahore (`31.5204`, `74.3587`).

4. In Terminal A, start the API:

   ```sh
   source .venv/bin/activate
   python app.py
   ```

5. In Terminal B, start computer vision with four local video replays:

   ```sh
   source .venv/bin/activate
   VISION_MAX_FPS=1 SHOW_WINDOW=0 python vision_engine.py
   ```

   These are recordings, not live CCTV. To run the vision engine against a camera instead, use a reachable device/stream URL in the CCTV source controls.

6. In Terminal C, start the dashboard:

   ```sh
   cd frontend
   npm ci
   npm run dev -- --host 127.0.0.1
   ```

7. In Terminal D, run the end-to-end smoke test:

   ```sh
   source .venv/bin/activate
   python scripts/smoke_test.py
   ```

   The smoke test checks API/database health, authenticated controller and vision status, then posts a uniquely identified dispatch event using `DISPATCH_WEBHOOK_SECRET` from `.env` and confirms that it is logged without automatic preemption.

The replay profile publishes `uploads/real_traffic_north.mp4` to MediaMTX at `junction-cam`; the CCTV player uses `http://localhost:8889/junction-cam/whep` with HLS fallback at `http://localhost:8888/junction-cam/index.m3u8`. To stop only the optional replay publisher, run `docker compose --profile replay stop replay`.

For an IP camera, put its RTSP source URL in the local `.env` as `CAMERA_RTSP_URL` and restart MediaMTX; stop the replay publisher so it does not compete for the same path. For an iPhone/Larix publisher, set `MEDIA_INGEST_BIND_ADDRESS` in `.env` to the Mac's private LAN address, recreate the MediaMTX service, and publish to `rtmp://<MAC-LAN-IP>:1935/junction-cam`. Open ingest ports only on a trusted private network; the local development publisher has no credentials. Keep camera credentials in `.env`, never in `mediamtx.yml` or the frontend.

## Configure and start the API

1. Use the Compose database profile above, or install MySQL 8 locally and set the matching `DB_HOST`, `DB_PORT`, `DB_USER`, and `DB_PASSWORD` in `.env`.
2. Create `.env` from `.env.example` if it does not exist; set local JWT/API values and MySQL connection details.
3. Run the idempotent initializer using a MySQL account permitted to create the database/tables and seed data. If the runtime account is more restricted, apply the schema as a database administrator and then set `.env` to the runtime account:

   ```sh
   python init_db.py
   ```

   The database must already exist or the configured MySQL account must have permission to create it.
4. Ensure the runtime MySQL account has the required read/write privileges on the configured database.
5. Register any additional intersections and lanes before starting traffic sources. The seed data is `demo-junction` with four approaches (capacity 30, minimum green 10 seconds, maximum green 60 seconds).

6. Install Python dependencies and create an operator account:

   ```sh
   python3.11 -m venv .venv
   . .venv/bin/activate
   pip install -r requirements.txt
   flask --app app create-user
   ```

   The account command prompts for a role (`ADMIN` or `WARDEN`) and a password of at least 12 characters. Passwords are stored as Werkzeug password hashes.

7. Start the API:

   ```sh
   python app.py
   ```

   The API binds to loopback by default. Configure a production WSGI/Socket.IO deployment and TLS termination before exposing it to a network. The built-in threaded server is for local development.

## Start the dashboard

```sh
cd frontend
npm install
npm run dev
```

The Vite development server proxies `/api` and Socket.IO traffic to `http://127.0.0.1:5001`, so local development works on Vite's selected port without a CORS-origin mismatch. Set `VITE_API_URL` when the API is hosted elsewhere; that API must allow the dashboard origin in `CORS_ORIGINS`. Set matching override and fallback timing values with `MANUAL_OVERRIDE_SECONDS`, `FIXED_GREEN_SECONDS`, and `TRAFFIC_STALE_SECONDS`.
Use Node.js 20.19+ or 22.12+ for the Vite toolchain.

## Map and camera locations

The **Map & Locations** page uses OpenStreetMap tiles and does not require a Google Maps API key or billing account. Search for an intersection, use the browser's location control, or pan/zoom the map; choose **Place / move intersection pin** or a camera's **Place pin**, then click the map. Saved coordinates are stored in MySQL. Use **Open in Google Maps** to open a saved location in Google Maps.

The map uses OpenStreetMap's public tile and search services. Keep search requests occasional and follow the services' usage policies. `.env.example` uses Lahore (`31.5204`, `74.3587`) as a clearly documented example. Set `INTERSECTION_LATITUDE` and `INTERSECTION_LONGITUDE` in `.env`, then run `python init_db.py`; it fills an absent or incomplete junction coordinate pair without overwriting a complete saved location. Alternatively, place the pin in the map UI.

## MediaMTX / go2rtc browser relay

The root `docker-compose.yml` runs MediaMTX, Mosquitto, and optional MySQL/video-replay profiles. `mediamtx.yml` exposes RTSP (`8554`), RTMP (`1935`), SRT (`8890`), WebRTC/WHEP (`8889`), and low-latency HLS (`8888`). Ports bind to loopback by default; `MEDIA_INGEST_BIND_ADDRESS` can be set to a private LAN address when a phone must publish to the host. The CCTV page tries WebRTC/WHEP first and falls back to HLS:

```text
http://localhost:8889/junction-cam/whep
http://localhost:8888/junction-cam/index.m3u8
```

Change the browser playback URLs in the CCTV page if needed; they are saved on that device. The relay allows the local Vite origins in `mediamtx.yml`. `CAMERA_RTSP_URL` can configure MediaMTX to pull an IP-camera stream; leave it as `publisher` to accept RTSP/RTMP/SRT publishers or the optional local MP4 replay. Keep camera credentials in `.env`, not in the checked-in YAML or frontend URL. For AI detection, configure the separate per-lane vision source; the relay player is for browser viewing.

## Signal controller and emergency dispatch integration

The default provider is `SIGNAL_CONTROLLER_PROVIDER=simulator`. `GET /api/controller/status` returns the stable controller status contract and simulator telemetry. Selecting `ntcip1202` only stages a read-only adapter; it does not open SNMP sockets or send controller commands. No controller is installed, and a vendor-approved OID map and device commissioning are required before polling can be implemented. There is deliberately no physical write/preemption adapter.

Signal overrides, releasing overrides, clearing priority, and simulated dispatch preemption require an explicit operator confirmation in the UI and API. Incoming webhook/MQTT events are only validated, stored, and displayed; they never switch a signal automatically. A confirmed dispatch simulation changes software state only and is enabled for local testing by `ENABLE_EMERGENCY_SIMULATION=true`. The checked-in default controller remains the simulator; no command is sent to physical hardware.

For local REST webhook ingestion, the smoke test uses `POST /api/dispatch/events` with `X-Dispatch-Secret` from `.env`. External dispatch systems can also use `POST /api/dispatch/webhook/<intersection_id>`:

```json
{
  "incident_id": "incident-123",
  "unit_type": "ambulance",
  "approach_direction": "northbound",
  "eta_seconds": 60,
  "priority_level": 5,
  "clear_event": false
}
```

For local MQTT ingestion, `.env.example` configures `MQTT_BROKER_URL=mqtt://127.0.0.1:1883` and `MQTT_DISPATCH_TOPIC=dispatch/junction/+/preemption`. This anonymous broker is loopback-only for development. Remote brokers require `mqtts://`; credentials are rejected over plaintext transport. Both transports write to `dispatch_event_log`, emit a `dispatch_event` Socket.IO event, and require an operator to explicitly confirm any software simulation. Never commit `.env` or send webhook secrets in chat.

## Start computer vision

Set `CAMERA_SOURCE`, `YOLO_MODEL`, and `LANE_CONFIG` in `.env`, and run:

```sh
python vision_engine.py
```

`CAMERA_SOURCE` supports a local device index, a local video path, or a network/mobile camera URL:

```env
CAMERA_SOURCE=0
# or
CAMERA_SOURCE=http://PHONE_IP:8080/video
# or
CAMERA_SOURCE=rtsp://PHONE_IP:8554/live
```

Video files and HTTP/RTSP camera streams can be configured per lane in **CCTV & Perception**. Local files are replays, not live CCTV. After connecting a reachable phone/IP-camera stream, the dashboard labels its feed according to the configured source type. The iPhone must be on the same reachable network and provide a compatible stream URL; the dashboard cannot turn on the iPhone camera by itself.

For the dashboard/CCTV database metadata, update the matching camera source URI after the mobile stream is available:

```sql
UPDATE camera
SET source_uri = 'http://PHONE_IP:8080/video', is_active = TRUE
WHERE camera_id = 'cam-north';
```

Repeat the `UPDATE` for `cam-south`, `cam-east`, or `cam-west` when that specific camera stream is assigned.

## Per-lane camera sources

The CCTV page has an independent source selector for `northbound`, `southbound`, `eastbound`, and `westbound`. Each source supports:

- laptop or USB camera index such as `0` or `1`
- HTTP or RTSP mobile camera URL such as `http://PHONE_IP:8080/video`
- a local video file path such as `uploads/lane_test_northbound.mp4`
- browser upload of an MP4, MOV, AVI, MKV, M4V, or WebM file

Uploaded files are stored under `uploads/` and their absolute paths are saved in the `camera.source_uri` column. You can also assign a source directly in MySQL:

```sql
UPDATE camera SET source_uri = '0', is_active = TRUE WHERE lane_id = 'northbound';
UPDATE camera SET source_uri = 'uploads/lane_test_southbound.mp4', is_active = TRUE WHERE lane_id = 'southbound';
UPDATE camera SET source_uri = 'http://PHONE_IP:8080/video', is_active = TRUE WHERE lane_id = 'eastbound';
UPDATE camera SET source_uri = '/absolute/path/to/local.mp4', is_active = TRUE WHERE lane_id = 'westbound';
```

The vision engine reads `CAMERA_SOURCES` from the start API and opens a separate OpenCV capture for each lane, posts separate lane vehicle counts, and streams the separate lane frame under its lane ID. Assign a different camera or video source to each lane; the dashboard and API reject duplicate sources. If a lane has no active frame, its camera tile shows an offline placeholder instead of copying another lane's feed. A local file is validated before it is used as a lane source. Keep the database source URI and the selected dashboard source aligned for consistent monitoring. OpenCV logs an actionable error if the URL cannot be opened, including the IP/port, stream path, network, and firewall conditions to verify.
`LANE_CONFIG` is a JSON object keyed by lane ID. Each lane requires `intersection_id`, positive integer `capacity`, and `roi`, a polygon of normalized frame points (each coordinate between 0 and 1). Ensure lane IDs and intersection IDs have already been inserted in MySQL.

The default COCO `yolov8n.pt` recognizes cars, motorcycles, buses, and trucks, but does not have ambulance, police, or fire-engine classes. Emergency interrupts are only raised when a custom model exposes an emergency-specific label (`ambulance`, `police`, or `fire_engine`) and its confidence is at least 0.75. The system intentionally does not infer emergency status from an ordinary car or truck.

## Optional SUMO source

Install SUMO and its Python tools, set `SUMO_CONFIG` and comma-separated `SUMO_LANES`, then run:

```sh
python sumo_traci.py
```

Set `SUMO_LANE_CAPACITY` as a default or `SUMO_LANE_CAPACITIES` as comma-separated `lane_id=capacity` entries. SUMO lane IDs must also be registered in the database. Configure `SUMO_TLS_ID` and `SUMO_PHASE_MAP` as a JSON object mapping every configured lane ID to its distinct green-phase index in that traffic light's active program (for example, `{"northbound":0,"southbound":2}`). The script verifies that the selected phases actually green-light their mapped lanes. The baseline run uses the network's configured fixed-time program; the adaptive run posts measurements to the protected `/api/traffic-update` endpoint and applies the API's selected lane and green duration through TraCI. Use non-conflicting signal phases and do not map opposing/conflicting movements to the same phase. Both runs use `SUMO_SEED` (default `42`) to make their vehicle demand repeatable.

The script logs average accumulated waiting seconds per departed vehicle, average queue length, completed-vehicle throughput per minute, and their adaptive-minus-baseline differences. Each scenario's metrics are stored in `simulation_run_log`; an empty network run records zero-duration metrics. Start the Flask API first. The adaptive comparison stops with an explicit error if the backend reports a manual override, so manual intervention is not mislabeled as AI-only results. Emergency priority is honored by applying the backend-selected emergency green phase.

## API and controls

- `POST /api/login` accepts `{ "username", "password", "role" }` and returns a short-lived JWT.
- `POST /api/register` allows public creation of WARDEN accounts. ADMIN accounts must be created by an authorized administrator or with the existing `create-user` command.
- `POST /api/password-recovery-request` records an administrator-assisted password recovery request. It returns the same response whether or not the username exists.
- `POST /api/reset-password` is an ADMIN-only JWT route that resets an active account password.
- `GET /api/state` requires `Authorization: Bearer <token>`.
- `POST /api/manual-override` requires a JWT and accepts `intersection_id`, `lane_id`, `signal_state` (`GREEN` or `RED`), and `operator_confirmed: true`.
- `POST /api/manual-override`, `/api/release-override`, and `/api/emergency-resolution` require `operator_confirmed: true` in addition to a JWT.
- `POST /api/dispatch/webhook/<intersection_id>` requires the configured `X-Dispatch-Secret`; it records and broadcasts a request without signal actuation.
- `POST /api/dispatch/events` accepts the same secret-protected event shape with `intersection_id` in the JSON body; `GET /api/dispatch/events` remains the authenticated event-history endpoint.
- `GET /api/dispatch/events` and `GET /api/controller/status` require a JWT.
- `POST /api/traffic-update` requires `X-API-Key: <TRAFFIC_API_KEY>` and a JSON `lanes` array.
- Each recognized per-object vision detection is stored in `vehicle_detection_log`; lane aggregates are stored in `traffic_density`.
- `POST /api/source-status` and `/api/simulation-metrics` require the same API key; they report source availability and persist SUMO comparison metrics.
- Socket.IO clients authenticate with `{ "token": "<JWT>" }` and receive `traffic_data_stream`, `emergency_alert`, and `emergency_resolved` events.

At each intersection, the software simulator gives one lane green at a time, allocating a green duration using `minimum + (density / 100) * (maximum - minimum)`. A three-second yellow transition precedes a simulated signal switch. Emergency priority behavior is simulated only; it is not connected to a physical controller or CAD/dispatch system. A camera/source outage or stale traffic payload activates a fixed-time fallback; recovery returns the software state to adaptive timing. Manual overrides are rejected during emergency priority and expire after the configured timeout or can be released earlier. `/api/health` reports a degraded status when MySQL is unavailable.
# traffic-system
