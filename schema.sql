CREATE DATABASE IF NOT EXISTS traffic_control_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE traffic_control_db;

CREATE TABLE IF NOT EXISTS `user` (
  user_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  username VARCHAR(80) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('ADMIN', 'WARDEN') NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_user_username (username)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS intersection (
  intersection_id VARCHAR(80) NOT NULL,
  name VARCHAR(160) NOT NULL,
  latitude DECIMAL(10, 7) NULL,
  longitude DECIMAL(10, 7) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (intersection_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS lane (
  lane_id VARCHAR(100) NOT NULL,
  intersection_id VARCHAR(80) NOT NULL,
  name VARCHAR(160) NOT NULL,
  capacity SMALLINT UNSIGNED NOT NULL,
  min_green_seconds SMALLINT UNSIGNED NOT NULL DEFAULT 10,
  max_green_seconds SMALLINT UNSIGNED NOT NULL DEFAULT 60,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (lane_id),
  KEY idx_lane_intersection (intersection_id),
  CONSTRAINT fk_lane_intersection FOREIGN KEY (intersection_id)
    REFERENCES intersection (intersection_id) ON DELETE CASCADE,
  CONSTRAINT chk_lane_capacity CHECK (capacity > 0),
  CONSTRAINT chk_lane_green_times CHECK (max_green_seconds >= min_green_seconds)
) ENGINE=InnoDB;

INSERT IGNORE INTO intersection (intersection_id, name)
VALUES ('demo-junction', 'Demo Junction');

INSERT IGNORE INTO lane
  (lane_id, intersection_id, name, capacity, min_green_seconds, max_green_seconds)
VALUES
  ('northbound', 'demo-junction', 'Northbound', 30, 10, 60),
  ('southbound', 'demo-junction', 'Southbound', 30, 10, 60),
  ('eastbound', 'demo-junction', 'Eastbound', 30, 10, 60),
  ('westbound', 'demo-junction', 'Westbound', 30, 10, 60);

CREATE TABLE IF NOT EXISTS camera (
  camera_id VARCHAR(100) NOT NULL,
  lane_id VARCHAR(100) NOT NULL,
  source_uri VARCHAR(512) NOT NULL,
  latitude DECIMAL(10, 7) NULL,
  longitude DECIMAL(10, 7) NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (camera_id),
  KEY idx_camera_lane (lane_id),
  CONSTRAINT fk_camera_lane FOREIGN KEY (lane_id)
    REFERENCES lane (lane_id) ON DELETE CASCADE
) ENGINE=InnoDB;

INSERT IGNORE INTO camera
  (camera_id, lane_id, source_uri, is_active)
VALUES
  ('cam-north', 'northbound', '0', TRUE),
  ('cam-south', 'southbound', '0', TRUE),
  ('cam-east', 'eastbound', '0', TRUE),
  ('cam-west', 'westbound', '0', TRUE);

CREATE TABLE IF NOT EXISTS vehicle_detection_log (
  detection_log_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  lane_id VARCHAR(100) NOT NULL,
  vehicle_class VARCHAR(80) NOT NULL,
  confidence DECIMAL(5, 4) NOT NULL,
  detected_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (detection_log_id),
  KEY idx_detection_lane_time (lane_id, detected_at),
  CONSTRAINT fk_detection_lane FOREIGN KEY (lane_id)
    REFERENCES lane (lane_id) ON DELETE CASCADE,
  CONSTRAINT chk_detection_confidence CHECK (confidence BETWEEN 0 AND 1)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS traffic_density (
  density_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  lane_id VARCHAR(100) NOT NULL,
  vehicle_count SMALLINT UNSIGNED NOT NULL,
  density_score DECIMAL(5, 2) NOT NULL,
  density_level ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL') NOT NULL,
  emergency_detected BOOLEAN NOT NULL DEFAULT FALSE,
  observed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (density_id),
  KEY idx_density_lane_time (lane_id, observed_at),
  CONSTRAINT fk_density_lane FOREIGN KEY (lane_id)
    REFERENCES lane (lane_id) ON DELETE CASCADE,
  CONSTRAINT chk_density_score CHECK (density_score BETWEEN 0 AND 100)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS signal_control_log (
  signal_log_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  lane_id VARCHAR(100) NOT NULL,
  signal_state ENUM('RED', 'YELLOW', 'GREEN') NOT NULL,
  green_time_seconds SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  control_mode ENUM('AI', 'MANUAL', 'EMERGENCY') NOT NULL,
  changed_by BIGINT UNSIGNED NULL,
  changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (signal_log_id),
  KEY idx_signal_lane_time (lane_id, changed_at),
  CONSTRAINT fk_signal_lane FOREIGN KEY (lane_id)
    REFERENCES lane (lane_id) ON DELETE CASCADE,
  CONSTRAINT fk_signal_user FOREIGN KEY (changed_by)
    REFERENCES `user` (user_id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS emergency_vehicle_log (
  emergency_log_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  lane_id VARCHAR(100) NOT NULL,
  vehicle_class VARCHAR(80) NOT NULL,
  confidence DECIMAL(5, 4) NOT NULL,
  detected_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  cleared_at TIMESTAMP NULL,
  PRIMARY KEY (emergency_log_id),
  KEY idx_emergency_lane_time (lane_id, detected_at),
  CONSTRAINT fk_emergency_lane FOREIGN KEY (lane_id)
    REFERENCES lane (lane_id) ON DELETE CASCADE,
  CONSTRAINT chk_emergency_confidence CHECK (confidence BETWEEN 0 AND 1)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS dispatch_event_log (
  dispatch_event_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  intersection_id VARCHAR(80) NOT NULL,
  incident_id VARCHAR(128) NOT NULL,
  unit_type VARCHAR(80) NOT NULL,
  approach_direction VARCHAR(20) NOT NULL,
  eta_seconds INT UNSIGNED NOT NULL,
  priority_level TINYINT UNSIGNED NOT NULL,
  clear_event BOOLEAN NOT NULL DEFAULT FALSE,
  source ENUM('REST', 'MQTT') NOT NULL,
  received_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (dispatch_event_id),
  KEY idx_dispatch_intersection_time (intersection_id, received_at),
  KEY idx_dispatch_incident (incident_id),
  CONSTRAINT fk_dispatch_intersection FOREIGN KEY (intersection_id)
    REFERENCES intersection (intersection_id) ON DELETE CASCADE,
  CONSTRAINT chk_dispatch_priority CHECK (priority_level BETWEEN 1 AND 5)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS system_alert_log (
  alert_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  intersection_id VARCHAR(80) NULL,
  alert_type VARCHAR(80) NOT NULL,
  severity ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL') NOT NULL,
  message VARCHAR(1000) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at TIMESTAMP NULL,
  PRIMARY KEY (alert_id),
  KEY idx_alert_time (created_at),
  CONSTRAINT fk_alert_intersection FOREIGN KEY (intersection_id)
    REFERENCES intersection (intersection_id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS simulation_log (
  simulation_log_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  intersection_id VARCHAR(80) NOT NULL,
  lane_id VARCHAR(100) NOT NULL,
  vehicle_count SMALLINT UNSIGNED NOT NULL,
  density_score DECIMAL(5, 2) NOT NULL,
  simulation_time_seconds DECIMAL(12, 3) NULL,
  recorded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (simulation_log_id),
  KEY idx_simulation_intersection_time (intersection_id, recorded_at),
  CONSTRAINT fk_simulation_intersection FOREIGN KEY (intersection_id)
    REFERENCES intersection (intersection_id) ON DELETE CASCADE,
  CONSTRAINT fk_simulation_lane FOREIGN KEY (lane_id)
    REFERENCES lane (lane_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS simulation_run_log (
  simulation_run_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  simulation_id VARCHAR(64) NOT NULL,
  scenario ENUM('fixed-time', 'ai-adaptive') NOT NULL,
  seed INT UNSIGNED NOT NULL,
  intersection_id VARCHAR(80) NOT NULL,
  simulation_seconds DECIMAL(14, 3) NOT NULL,
  vehicles_departed INT UNSIGNED NOT NULL,
  vehicles_completed INT UNSIGNED NOT NULL,
  average_wait_seconds DECIMAL(14, 4) NOT NULL,
  average_queue_length DECIMAL(14, 4) NOT NULL,
  throughput_per_minute DECIMAL(14, 4) NOT NULL,
  recorded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (simulation_run_id),
  KEY idx_simulation_run_comparison (simulation_id, scenario),
  KEY idx_simulation_run_intersection_time (intersection_id, recorded_at),
  CONSTRAINT fk_simulation_run_intersection FOREIGN KEY (intersection_id)
    REFERENCES intersection (intersection_id) ON DELETE CASCADE,
  CONSTRAINT chk_simulation_run_completed
    CHECK (vehicles_completed <= vehicles_departed),
  CONSTRAINT chk_simulation_run_metrics
    CHECK (
      simulation_seconds >= 0
      AND average_wait_seconds >= 0
      AND average_queue_length >= 0
      AND throughput_per_minute >= 0
    )
) ENGINE=InnoDB;
