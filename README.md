qasim chutia # AI-Based Traffic Control System

## Components

- `app.py` — Flask REST API, JWT login, MySQL persistence, Socket.IO updates, AI signal timing, and manual overrides.
- `vision_engine.py` — YOLO/OpenCV lane ROI counting; sends lane metrics to the API.
- `sumo_traci.py` — optional SUMO TraCI lane-count source.
- `frontend/` — Vite/React operator dashboard.
- `schema.sql` — MySQL schema.

This is a reference implementation, not a certified traffic-signal controller. It does not directly operate physical signal hardware. Validate signal phases, interlocks, timing constraints, model accuracy, and jurisdiction-specific requirements before any field deployment.

## Configure and start the API

1. Install MySQL 8.
2. Copy `.env.example` to `.env`; generate distinct long random values for `JWT_SECRET_KEY` and `TRAFFIC_API_KEY`, and set `DB_NAME` (default `traffic_control_db`) and the MySQL connection values.
3. Run the idempotent initializer using a MySQL account permitted to create the database/tables and seed data. If the runtime account is more restricted, apply the schema as a database administrator and then set `.env` to the runtime account:

   ```sh
   python init_db.py
   ```

   The database must already exist or the configured MySQL account must have permission to create it.
4. Ensure the runtime MySQL account has the required read/write privileges on the configured database.
5. Register any additional intersections and lanes before starting traffic sources. The seed data is `demo-junction` with northbound and southbound lanes (capacity 30, minimum green 10 seconds, maximum green 60 seconds).

6. Install Python dependencies and create an operator account:

   ```sh
   python -m venv .venv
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
- `POST /api/manual-override` requires a JWT and accepts `intersection_id`, `lane_id`, and `signal_state` (`GREEN` or `RED`).
- `POST /api/release-override` requires a JWT and accepts `intersection_id`.
- `POST /api/emergency-resolution` requires an `ADMIN` or `WARDEN` JWT and accepts `intersection_id` and `lane_id`. It only acknowledges an emergency after the latest sensor update reports that lane clear; it cannot cancel an active emergency priority.
- `POST /api/traffic-update` requires `X-API-Key: <TRAFFIC_API_KEY>` and a JSON `lanes` array.
- Each recognized per-object vision detection is stored in `vehicle_detection_log`; lane aggregates are stored in `traffic_density`.
- `POST /api/source-status` and `/api/simulation-metrics` require the same API key; they report source availability and persist SUMO comparison metrics.
- Socket.IO clients authenticate with `{ "token": "<JWT>" }` and receive `traffic_data_stream`, `emergency_alert`, and `emergency_resolved` events.

At each intersection, normal operation gives one lane green at a time, allocating a green duration using `minimum + (density / 100) * (maximum - minimum)`. A three-second yellow transition precedes a signal switch. Emergency priority takes precedence over manual control and forces the chosen emergency lane green while all other lanes are red. A camera/source outage or stale traffic payload activates a fixed-time fallback; recovery returns control to adaptive timing. Manual overrides are rejected during emergency priority and expire after the configured timeout or can be released earlier. `/api/health` reports a degraded status when MySQL is unavailable.
# traffic-system
