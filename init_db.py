import json
import math
import os
import re
from pathlib import Path

import pymysql
from dotenv import load_dotenv


REQUIRED_TABLES = {
    "user",
    "intersection",
    "camera",
    "lane",
    "vehicle_detection_log",
    "traffic_density",
    "signal_control_log",
    "emergency_vehicle_log",
    "system_alert_log",
    "simulation_log",
    "simulation_run_log",
    "dispatch_event_log",
}


def _configured_intersection_coordinates() -> tuple[float, float] | None:
    latitude = os.getenv("INTERSECTION_LATITUDE", "").strip()
    longitude = os.getenv("INTERSECTION_LONGITUDE", "").strip()
    if not latitude and not longitude:
        return None
    if not latitude or not longitude:
        raise RuntimeError("Set both INTERSECTION_LATITUDE and INTERSECTION_LONGITUDE.")
    try:
        coordinates = float(latitude), float(longitude)
    except ValueError as exc:
        raise RuntimeError("Intersection coordinates must be valid numbers.") from exc
    if (
        not all(math.isfinite(value) for value in coordinates)
        or not -90 <= coordinates[0] <= 90
        or not -180 <= coordinates[1] <= 180
    ):
        raise RuntimeError("Intersection coordinates are outside valid latitude/longitude ranges.")
    return coordinates


def _configured_local_camera_sources(workspace_root: Path) -> dict[str, str]:
    raw_sources = os.getenv("CAMERA_SOURCES", "").strip()
    if not raw_sources:
        return {}
    try:
        sources = json.loads(raw_sources)
    except json.JSONDecodeError as exc:
        raise RuntimeError("CAMERA_SOURCES must be a valid JSON object.") from exc
    if not isinstance(sources, dict):
        raise RuntimeError("CAMERA_SOURCES must be a JSON object keyed by lane ID.")

    local_sources = {}
    for lane_id, source in sources.items():
        if lane_id not in {"northbound", "southbound", "eastbound", "westbound"}:
            raise RuntimeError(f"Unknown lane in CAMERA_SOURCES: {lane_id}")
        if not isinstance(source, str) or not source.strip():
            raise RuntimeError(f"CAMERA_SOURCES has an invalid source for {lane_id}.")
        source = source.strip()
        if source.isdigit() or "://" in source:
            continue
        source_path = Path(source).expanduser()
        if not source_path.is_absolute():
            source_path = workspace_root / source_path
        if source_path.is_file():
            local_sources[lane_id] = str(source_path.resolve())
    return local_sources


def _connect(database: str | None = None):
    options = {
        "host": os.getenv("DB_HOST", "127.0.0.1"),
        "port": int(os.getenv("DB_PORT", "3306")),
        "user": os.getenv("DB_USER", ""),
        "password": os.getenv("DB_PASSWORD", ""),
        "charset": "utf8mb4",
        "connect_timeout": 5,
        "read_timeout": 10,
        "write_timeout": 10,
        "autocommit": False,
    }
    if database is not None:
        options["database"] = database
    return pymysql.connect(**options)


def initialize_database() -> None:
    load_dotenv()
    database = os.getenv("DB_NAME", "traffic_control_db")
    if not re.fullmatch(r"[A-Za-z0-9_]+", database):
        raise RuntimeError("DB_NAME must contain only letters, numbers, and underscores.")
    intersection_coordinates = _configured_intersection_coordinates()

    relocated_camera_sources = 0
    workspace_root = Path(__file__).resolve().parent
    local_camera_sources = _configured_local_camera_sources(workspace_root)
    try:
        connection = _connect(database)
    except pymysql.err.OperationalError as exc:
        if not exc.args or exc.args[0] != 1049:
            raise
        connection = _connect()
        try:
            with connection.cursor() as cursor:
                cursor.execute(
                    f"CREATE DATABASE IF NOT EXISTS `{database}` "
                    "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
                )
            connection.commit()
        finally:
            connection.close()
        connection = _connect(database)

    try:
        schema_path = Path(__file__).with_name("schema.sql")
        schema = schema_path.read_text(encoding="utf-8").replace(
            "traffic_control_db", database
        )
        statements = [statement.strip() for statement in schema.split(";")]
        if len(statements) < 3 or not statements[0].startswith("CREATE DATABASE"):
            raise RuntimeError("schema.sql must begin with CREATE DATABASE and USE statements.")

        with connection.cursor() as cursor:
            for statement in statements[2:]:
                if statement:
                    cursor.execute(statement)
            cursor.execute("SHOW COLUMNS FROM camera LIKE 'latitude'")
            if cursor.fetchone() is None:
                cursor.execute("ALTER TABLE camera ADD COLUMN latitude DECIMAL(10, 7) NULL")
            cursor.execute("SHOW COLUMNS FROM camera LIKE 'longitude'")
            if cursor.fetchone() is None:
                cursor.execute("ALTER TABLE camera ADD COLUMN longitude DECIMAL(10, 7) NULL")
            if intersection_coordinates is not None:
                cursor.execute(
                    """
                    UPDATE intersection
                    SET latitude = %s, longitude = %s
                    WHERE intersection_id = 'demo-junction'
                      AND (latitude IS NULL OR longitude IS NULL)
                    """,
                    intersection_coordinates,
                )
            upload_dir = workspace_root / "uploads"
            cursor.execute("SELECT camera_id, lane_id, source_uri FROM camera")
            for camera in cursor.fetchall():
                camera_id, lane_id, source_uri = camera
                if not source_uri:
                    continue
                configured_source = local_camera_sources.get(lane_id)
                if source_uri.isdigit() and configured_source:
                    cursor.execute(
                        "UPDATE camera SET source_uri = %s WHERE camera_id = %s",
                        (configured_source, camera_id),
                    )
                    continue
                if source_uri.isdigit() or "://" in source_uri:
                    continue
                source_path = Path(source_uri).expanduser()
                if source_path.resolve().is_relative_to(workspace_root):
                    continue
                local_source = upload_dir / source_path.name
                if local_source.is_file():
                    if source_path.is_file() and "Traffic_Control_System" not in source_path.parts:
                        continue
                    cursor.execute(
                        "UPDATE camera SET source_uri = %s WHERE camera_id = %s",
                        (str(local_source.resolve()), camera_id),
                    )
                    relocated_camera_sources += 1
            cursor.execute("SHOW TABLES")
            existing_tables = {row[0].lower() for row in cursor.fetchall()}
            missing_tables = REQUIRED_TABLES - existing_tables
            if missing_tables:
                raise RuntimeError(
                    f"Schema initialization did not create required tables: "
                    f"{', '.join(sorted(missing_tables))}."
                )
            cursor.execute(
                """
                SELECT lane_id, capacity, min_green_seconds, max_green_seconds
                FROM lane
                WHERE intersection_id = %s
                """,
                ("demo-junction",),
            )
            seeded_lanes = {
                row[0]: (row[1], row[2], row[3]) for row in cursor.fetchall()
            }
            expected_lanes = {
                "northbound": (30, 10, 60),
                "southbound": (30, 10, 60),
                "eastbound": (30, 10, 60),
                "westbound": (30, 10, 60),
            }
            if any(seeded_lanes.get(key) != value for key, value in expected_lanes.items()):
                raise RuntimeError("Default demo-junction lane seed is missing or incomplete.")
        connection.commit()
        print(
            f"Database '{database}' initialized; verified {len(REQUIRED_TABLES)} tables "
            "and the four demo-junction lanes."
        )
        if relocated_camera_sources:
            print(f"Relocated {relocated_camera_sources} camera source path(s) into this workspace.")
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


if __name__ == "__main__":
    initialize_database()
