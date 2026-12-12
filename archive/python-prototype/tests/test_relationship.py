import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from artificial_human.db import DEFAULT_STATE
from artificial_human.relationship import (
    advance_stage, evaluate_stage, openness_profile,
)


def strong_relationship():
    rel = dict(DEFAULT_STATE["relationship"])
    rel.update({
        "trust": 0.95, "closeness": 0.95, "safety": 0.95,
        "affection_bond": 0.95, "commitment": 0.95, "respect": 0.95,
        "unresolved_hurt": 0.0,
    })
    return rel


class RelationshipTest(unittest.TestCase):
    def test_starts_as_kenalan_and_cannot_skip(self):
        rel = strong_relationship()
        rel, milestone = advance_stage(rel, shared_episodes=5000)
        self.assertEqual(rel["status"], "teman")  # satu tahap saja
        self.assertIsNotNone(milestone)

    def test_romantic_stage_needs_mutual_consent(self):
        rel = strong_relationship()
        rel["stage_index"] = 3  # sahabat
        rel["status"] = "sahabat"
        evaluation = evaluate_stage(rel, shared_episodes=5000)
        self.assertFalse(evaluation["ready_for_next"])
        rel["consent_user"] = True
        rel["consent_self"] = True
        rel, milestone = advance_stage(rel, shared_episodes=5000)
        self.assertEqual(rel["status"], "pendekatan")

    def test_unresolved_hurt_blocks_and_history_required(self):
        rel = strong_relationship()
        rel["unresolved_hurt"] = 0.8
        self.assertFalse(evaluate_stage(rel, 5000)["ready_for_next"])
        rel["unresolved_hurt"] = 0.0
        self.assertFalse(evaluate_stage(rel, 0)["ready_for_next"])


    def test_openness_and_tolerance_grow_with_closeness(self):
        early = strong_relationship()
        early["stage_index"] = 0
        wife = strong_relationship()
        wife["stage_index"] = 8
        self.assertGreater(
            openness_profile(wife)["openness"], openness_profile(early)["openness"]
        )
        self.assertGreater(
            openness_profile(wife)["tolerance"], openness_profile(early)["tolerance"]
        )
        self.assertIn("suami-istri", openness_profile(wife)["depth"])
        hurt = dict(wife, unresolved_hurt=0.9)
        self.assertLess(
            openness_profile(hurt)["openness"], openness_profile(wife)["openness"]
        )


if __name__ == "__main__":
    unittest.main()
