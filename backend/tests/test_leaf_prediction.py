from __future__ import annotations

import io
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from PIL import Image

import app
from services.disease_model_service import CLASS_NAMES_PATH, MODEL_PATH


class LeafPredictionRouteTests(unittest.TestCase):
    def setUp(self) -> None:
        self._temp_dir = tempfile.TemporaryDirectory()
        self._original_db_path = app.DB_PATH
        app.DB_PATH = Path(self._temp_dir.name) / "test.sqlite3"
        app.init_db()
        self.client = app.app.test_client()

    def tearDown(self) -> None:
        app.DB_PATH = self._original_db_path
        self._temp_dir.cleanup()

    def make_png(self, color=(30, 120, 45)) -> bytes:
        buffer = io.BytesIO()
        Image.new("RGB", (32, 32), color=color).save(buffer, format="PNG")
        return buffer.getvalue()

    def test_missing_current_image_returns_400(self) -> None:
        response = self.client.post("/predict", data={})
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.get_json()["error_code"], "IMAGE_REQUIRED")

    def test_invalid_image_returns_400(self) -> None:
        response = self.client.post("/predict", data={"image_current": (io.BytesIO(b"not an image"), "leaf.png")})
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.get_json()["error_code"], "IMAGE_INVALID")

    def test_model_health_reports_artifacts(self) -> None:
        response = self.client.get("/health/disease-model")
        expected = MODEL_PATH.is_file() and CLASS_NAMES_PATH.is_file()
        self.assertEqual(response.status_code, 200 if expected else 503)
        self.assertEqual(response.get_json()["available"], expected)

    def test_imported_server_initializes_mysql_on_first_request(self) -> None:
        previous = (app.MYSQL_READY, app.MYSQL_INIT_ERROR, app.MYSQL_INIT_ATTEMPTED)
        app.MYSQL_READY = False
        app.MYSQL_INIT_ERROR = ""
        app.MYSQL_INIT_ATTEMPTED = False
        try:
            with patch.object(app, "init_mysql") as initialize:
                response = self.client.get("/health/disease-model")
            initialize.assert_called_once_with()
            self.assertEqual(response.status_code, 200)
            self.assertTrue(app.MYSQL_READY)
        finally:
            app.MYSQL_READY, app.MYSQL_INIT_ERROR, app.MYSQL_INIT_ATTEMPTED = previous

    def test_detection_and_weather_do_not_require_mysql(self) -> None:
        previous = (app.MYSQL_READY, app.MYSQL_INIT_ERROR, app.MYSQL_INIT_ATTEMPTED)
        app.MYSQL_READY = False
        app.MYSQL_INIT_ERROR = "Unavailable in test"
        app.MYSQL_INIT_ATTEMPTED = True
        try:
            with patch.object(app, "fetch_weather", return_value={}), \
                 patch.object(app, "_live_snapshot", return_value={"temperature": 21.0}), \
                 patch.object(app, "reverse_geocode", return_value="Test location"):
                response = self.client.get("/weather/current?lat=12.9&lon=77.5")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.get_json()["temperature"], 21.0)
        finally:
            app.MYSQL_READY, app.MYSQL_INIT_ERROR, app.MYSQL_INIT_ATTEMPTED = previous

    def test_detection_history_and_login_routes_are_registered(self) -> None:
        rules = {rule.rule for rule in app.app.url_map.iter_rules()}
        self.assertIn("/predict", rules)
        self.assertIn("/history", rules)
        self.assertIn("/auth/login", rules)

    def test_import_initializes_sqlite_tables_for_all_startup_modes(self) -> None:
        with app.get_db() as conn:
            tables = {row[0] for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        self.assertIn("env_snapshots", tables)
        self.assertIn("predictions", tables)

    def test_valid_photo_uses_local_multiclass_model_without_mysql(self) -> None:
        if not MODEL_PATH.is_file() or not CLASS_NAMES_PATH.is_file():
            self.skipTest("Disease model artifact is not present.")
        old_mysql_ready = app.MYSQL_READY
        old_mysql_init_attempted = app.MYSQL_INIT_ATTEMPTED
        app.MYSQL_READY = False
        app.MYSQL_INIT_ATTEMPTED = True
        try:
            response = self.client.post("/predict", data={"image_current": (io.BytesIO(self.make_png()), "leaf.png")})
        finally:
            app.MYSQL_READY = old_mysql_ready
            app.MYSQL_INIT_ATTEMPTED = old_mysql_init_attempted
        self.assertEqual(response.status_code, 200, response.get_json())
        body = response.get_json()
        self.assertTrue(body["current"]["crop"])
        self.assertTrue(body["current"]["disease"])
        self.assertGreaterEqual(body["current"]["confidence"], 0.0)
        self.assertLessEqual(body["current"]["confidence"], 1.0)
        self.assertEqual(body["current"]["not_sure"], body["current"]["confidence"] < 0.7)
        self.assertIsNone(body["previous"])
        self.assertIsInstance(body["history_id"], int)
        saved = self.client.get("/history").get_json()
        self.assertEqual(saved[0]["id"], str(body["history_id"]))
        self.assertIn(body["current"]["disease"], saved[0]["disease"])

    def test_optional_previous_photo_returns_comparison(self) -> None:
        response = self.client.post("/predict", data={
            "image_current": (io.BytesIO(self.make_png((30, 120, 45))), "current.png"),
            "image_previous": (io.BytesIO(self.make_png((180, 80, 35))), "previous.png"),
        })
        self.assertEqual(response.status_code, 200, response.get_json())
        body = response.get_json()
        self.assertIsNotNone(body["previous"])
        self.assertGreaterEqual(len(body["changes"]), 1)
        self.assertFalse(any("severity" in message.lower() for message in body["changes"]))


if __name__ == "__main__":
    unittest.main()
