import sys
import tempfile
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from artificial_human import emotion, memory
from artificial_human.db import Store


class EmotionMemoryTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.store = Store(Path(self.tmp.name) / "test.db")

    def tearDown(self):
        self.tmp.cleanup()

    def test_emotion_persists_and_decays(self):
        state = self.store.load_state()
        state = emotion.apply_shift(state, {"anger": 0.9})  # dibatasi sistem
        self.assertLessEqual(state["emotions"]["anger"], 0.35)
        state["updated_at"] = time.time() - 8 * 3600  # 8 jam lalu = 1 waktu paruh marah
        state = emotion.decay(state)
        self.assertAlmostEqual(state["emotions"]["anger"], 0.175, places=2)

    def test_emotional_memory_retrieved_by_trigger(self):
        self.store.add_memory({
            "kind": "emotional",
            "event": "Dia janji ngabari jam 8, baru muncul jam 11 tanpa penjelasan",
            "felt": {"anger": 0.6, "sadness": 0.5},
            "valence": -0.65, "intensity": 0.7,
            "triggers": ["janji", "nunggu kabar"],
            "meaning": "Merasa tidak dipentingkan",
            "resolved": False, "importance": 0.8,
        })
        found = memory.retrieve(self.store, "maaf ya soal janji kemarin")
        self.assertEqual(len(found), 1)
        self.assertLess(found[0]["valence"], 0)


if __name__ == "__main__":
    unittest.main()
