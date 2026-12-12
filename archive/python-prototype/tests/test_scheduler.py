import sys
import tempfile
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from artificial_human.config import Config
from artificial_human.db import Store
from artificial_human.scheduler import evaluate_initiative, next_due, parse_due


class SchedulerTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.store = Store(Path(self.tmp.name) / "test.db")

    def tearDown(self):
        self.tmp.cleanup()

    def test_reminder_and_self_schedule(self):
        self.store.create_schedule("user", "reminder_user", "minum obat", "", time.time() - 1)
        self.store.create_schedule("self", "check_in", "tanya kabarnya", "", time.time() + 3600)
        due = self.store.due_schedules()
        self.assertEqual(len(due), 1)
        self.assertEqual(due[0]["kind"], "reminder_user")
        self.assertEqual(len(self.store.list_schedules()), 2)

    def test_recurrence(self):
        due = parse_due("2026-12-12T08:00:00+07:00")
        nxt = next_due(due, "daily", now=due + 3600)
        self.assertEqual(nxt, due + 86400)
        self.assertIsNone(next_due(due, "once"))

    def test_initiative_quiet_hours_and_limits(self):
        config = Config()
        state = self.store.load_state()
        state["social_need"] = 0.9
        daytime = evaluate_initiative(state, 20, 1, 0, None, 14, config)
        self.assertTrue(daytime["act"])
        night = evaluate_initiative(state, 20, 1, 0, None, 2, config)
        self.assertFalse(night["act"])
        capped = evaluate_initiative(state, 20, 1, 99, None, 14, config)
        self.assertFalse(capped["act"])


if __name__ == "__main__":
    unittest.main()
