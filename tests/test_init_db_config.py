import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from init_db import (
    _configured_intersection_coordinates,
    _configured_local_camera_sources,
)


class IntersectionCoordinateConfigTests(unittest.TestCase):
    def test_coordinates_are_optional_until_configured(self):
        with patch.dict(
            os.environ,
            {"INTERSECTION_LATITUDE": "", "INTERSECTION_LONGITUDE": ""},
        ):
            self.assertIsNone(_configured_intersection_coordinates())

    def test_valid_coordinates_are_parsed(self):
        with patch.dict(
            os.environ,
            {"INTERSECTION_LATITUDE": "31.4697", "INTERSECTION_LONGITUDE": "74.2728"},
        ):
            self.assertEqual(
                _configured_intersection_coordinates(),
                (31.4697, 74.2728),
            )

    def test_partial_or_out_of_range_coordinates_are_rejected(self):
        with patch.dict(
            os.environ,
            {"INTERSECTION_LATITUDE": "31.4697", "INTERSECTION_LONGITUDE": ""},
        ):
            with self.assertRaisesRegex(RuntimeError, "Set both"):
                _configured_intersection_coordinates()
        with patch.dict(
            os.environ,
            {"INTERSECTION_LATITUDE": "91", "INTERSECTION_LONGITUDE": "0"},
        ):
            with self.assertRaisesRegex(RuntimeError, "outside valid"):
                _configured_intersection_coordinates()


class LocalCameraSourceConfigTests(unittest.TestCase):
    def test_existing_local_files_are_resolved_for_known_lanes(self):
        with TemporaryDirectory() as temporary_directory:
            workspace_root = Path(temporary_directory)
            replay_path = workspace_root / "north.mp4"
            replay_path.touch()
            with patch.dict(
                os.environ,
                {
                    "CAMERA_SOURCES": json.dumps(
                        {
                            "northbound": "north.mp4",
                            "southbound": "rtsp://camera.local/live",
                        }
                    )
                },
            ):
                self.assertEqual(
                    _configured_local_camera_sources(workspace_root),
                    {"northbound": str(replay_path.resolve())},
                )

    def test_invalid_camera_source_configuration_is_rejected(self):
        with patch.dict(os.environ, {"CAMERA_SOURCES": "not-json"}):
            with self.assertRaisesRegex(RuntimeError, "valid JSON object"):
                _configured_local_camera_sources(Path.cwd())
        with patch.dict(os.environ, {"CAMERA_SOURCES": '{"unknown":"clip.mp4"}'}):
            with self.assertRaisesRegex(RuntimeError, "Unknown lane"):
                _configured_local_camera_sources(Path.cwd())


if __name__ == "__main__":
    unittest.main()
