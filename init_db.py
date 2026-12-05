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
}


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
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


if __name__ == "__main__":
    initialize_database()
