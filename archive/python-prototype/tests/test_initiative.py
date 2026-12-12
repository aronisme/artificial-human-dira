import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from artificial_human.config import Config
from artificial_human.db import Store
from artificial_human.initiative import (
    apply_initiative_feedback,
    evaluate_active_initiative,
)
from artificial_human.layers import Companion


def perception(kind="playful", strength=0.7, hurt=0.0, sadness=0.0):
    return {
        "initiative": {"type": kind, "strength": strength,
                       "reason": "penasaran", "content": "godain dia"},
        "appraisal": {"hurt": hurt, "threat": 0.0},
        "user_emotion": {"sadness": sadness},
    }


class ActiveInitiativeTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.store = Store(Path(self.tmp.name) / "test.db")
        self.state = self.store.load_state()

    def tearDown(self):
        self.tmp.cleanup()

    def test_casual_moment_initiative_acts(self):
        decision = evaluate_active_initiative(perception(), self.state)
        self.assertTrue(decision["act"])
        self.assertEqual(decision["type"], "playful")

    def test_serious_moment_holds_intrusive_initiative(self):
        decision = evaluate_active_initiative(
            perception(hurt=0.8, sadness=0.8), self.state
        )
        self.assertFalse(decision["act"])
        self.assertIn("momen serius, dengarkan dulu", decision["reasons"])

    def test_serious_moment_gentle_question_capped(self):
        decision = evaluate_active_initiative(
            perception(kind="follow_up_question", strength=0.9, sadness=0.8),
            self.state,
        )
        self.assertTrue(decision["act"])
        self.assertLessEqual(decision["strength"], 0.4)

    def test_repeated_initiative_is_dampened(self):
        self.state["recent_initiatives"] = ["playful"]
        decision = evaluate_active_initiative(
            perception(strength=0.6), self.state
        )
        self.assertFalse(decision["act"])  # 0.6 * 0.55 < ambang

    def test_learned_preference_shifts_strength(self):
        self.state = apply_initiative_feedback(
            self.state, {"type": "playful", "delta": -0.15}
        )
        self.state = apply_initiative_feedback(
            self.state, {"type": "playful", "delta": -0.15}
        )
        self.assertEqual(self.state["initiative_preferences"]["playful"], -0.3)
        decision = evaluate_active_initiative(
            perception(strength=0.4), self.state
        )
        self.assertFalse(decision["act"])  # 0.4 - 0.075 < ambang

    def test_layer3_learns_from_reaction_to_previous_initiative(self):
        class FakeLLM:
            def chat_json(self, model, system, user):
                payload = json.loads(user)
                assert payload["episode_sebelumnya"]["decision"]["act"]
                return {
                    "memory": None,
                    "relationship_shift": {},
                    "initiative_feedback": {
                        "type": "playful", "delta": -0.15,
                        "reason": "dia bilang jangan bercanda dulu",
                    },
                    "diary": "",
                    "schedules": [],
                }

        companion = Companion(Config(), self.store, FakeLLM(), {"name": "Nara"})
        previous = {
            "reply": "cieee capek nih yee",
            "perception": {
                "initiative": {"type": "playful", "strength": 0.7},
                "initiative_decision": {"type": "playful", "act": True},
            },
        }
        companion.consolidate(
            "jangan bercanda dulu, aku lagi serius",
            {}, "oke, aku dengerin", self.state, previous,
        )
        learned = self.store.load_state()["initiative_preferences"]
        self.assertEqual(learned["playful"], -0.15)


if __name__ == "__main__":
    unittest.main()
