import math
import time

from .db import EMOTIONS

# Emosi meluruh dengan waktu paruh berbeda (jam).
HALF_LIFE_HOURS = {
    "joy": 6, "sadness": 24, "anger": 8, "fear": 4, "anxiety": 12,
    "shame": 24, "affection": 72, "jealousy": 18, "boredom": 3,
    "relief": 4, "disappointment": 24, "pride": 12,
}

MAX_SHIFT_PER_MESSAGE = 0.35


def clamp(value: float, low: float = 0.0, high: float = 1.0) -> float:
    return max(low, min(high, value))


def decay(state: dict, now: float = None) -> dict:
    """Emosi aktif mereda seiring waktu; ingatan emosionalnya tidak ikut hilang."""
    now = now or time.time()
    updated = state.get("updated_at")
    if updated:
        hours = max(0.0, (now - updated) / 3600)
        for emotion in EMOTIONS:
            factor = math.pow(0.5, hours / HALF_LIFE_HOURS[emotion])
            state["emotions"][emotion] = clamp(state["emotions"][emotion] * factor)
        state["mood"] *= math.pow(0.5, hours / 48)
        # Lama tidak ditemani -> kebutuhan sosial naik pelan-pelan.
        state["social_need"] = clamp(state["social_need"] + hours * 0.01)
    state["updated_at"] = now
    return state


def apply_shift(state: dict, shift: dict) -> dict:
    """Layer 1 mengusulkan pergeseran; sistem membatasi besarnya."""
    for emotion, delta in (shift or {}).items():
        if emotion not in EMOTIONS:
            continue
        delta = max(-MAX_SHIFT_PER_MESSAGE, min(MAX_SHIFT_PER_MESSAGE, float(delta)))
        state["emotions"][emotion] = clamp(state["emotions"][emotion] + delta)
    return state


def dominant(state: dict) -> list:
    return sorted(state["emotions"].items(), key=lambda kv: kv[1], reverse=True)[:3]
