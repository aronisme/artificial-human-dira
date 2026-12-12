"""Inisiatif di dalam percakapan aktif.

Layer 1 mengusulkan kemauannya sendiri; modul ini remnya. LLM boleh
penasaran, usil, atau ingin mengajak — tapi sistem yang memastikan dia
tidak merebut percakapan di setiap pesan dan tidak bercanda di momen
yang salah. Layer 3 kemudian belajar dari reaksi lawan bicara, dan
preferensi hasil belajar itu menggeser kekuatan usulan berikutnya.
"""

INITIATIVE_TYPES = {
    "none", "follow_up_question", "share_opinion", "recall_memory",
    "propose", "playful", "change_topic", "use_tool", "schedule",
    "set_boundary", "close_topic",
}

# Inisiatif yang merebut arah obrolan; ditahan saat momennya serius.
INTRUSIVE = {"playful", "change_topic", "propose", "share_opinion"}

ACT_THRESHOLD = 0.35


def _clamp(value, low=0.0, high=1.0):
    return max(low, min(high, float(value)))


def evaluate_active_initiative(perception: dict, state: dict) -> dict:
    """Nilai usulan inisiatif layer 1 untuk balasan ini.

    Mengembalikan keputusan akhir: act atau tidak, kekuatan efektif
    setelah ditimbang preferensi hasil belajar, pengulangan, dan
    keseriusan momen — beserta alasan remnya, supaya bisa diperiksa.
    """
    proposed = perception.get("initiative") or {}
    kind = proposed.get("type", "none")
    if kind not in INITIATIVE_TYPES:
        kind = "none"
    strength = _clamp(proposed.get("strength", 0.0))
    reasons = []

    if kind == "none" or strength == 0:
        return {"type": "none", "act": False, "strength": 0.0,
                "proposed_strength": strength, "reasons": ["tidak ada usulan"]}

    # Hasil belajar layer 3: inisiatif yang disambut menguat, yang
    # bikin risih melemah. Geserannya dibatasi supaya soul tetap terasa.
    preference = _clamp(
        (state.get("initiative_preferences") or {}).get(kind, 0.0), -1.0, 1.0
    )
    effective = strength + 0.25 * preference
    if preference:
        reasons.append(f"preferensi hasil belajar {preference:+.2f}")

    # Jangan inisiatif yang sama terus-terusan: hidup itu bervariasi,
    # mengulang itu mengganggu.
    recent = state.get("recent_initiatives") or []
    if kind in recent[-2:]:
        effective *= 0.55
        reasons.append("baru saja dipakai, diredam")

    # Momen serius/sakit: dengarkan dulu. Inisiatif yang merebut arah
    # ditahan; bertanya lembut boleh tapi kecil; memasang batas tetap
    # haknya sebagai makhluk hidup.
    appraisal = perception.get("appraisal") or {}
    user_emotion = perception.get("user_emotion") or {}
    serious = (
        float(appraisal.get("hurt", 0)) >= 0.55
        or float(appraisal.get("threat", 0)) >= 0.55
        or float(user_emotion.get("sadness", 0)) >= 0.6
        or float(user_emotion.get("fear", 0)) >= 0.6
    )
    if serious and kind in INTRUSIVE:
        return {"type": kind, "act": False, "strength": 0.0,
                "proposed_strength": strength,
                "reasons": reasons + ["momen serius, dengarkan dulu"]}
    if serious and kind == "follow_up_question":
        effective = min(effective, 0.4)
        reasons.append("momen serius, tanya seperlunya saja")

    effective = _clamp(effective)
    act = effective >= ACT_THRESHOLD
    if not act:
        reasons.append("kekuatannya belum cukup, cukup menjawab")
    return {"type": kind, "act": act, "strength": round(effective, 3),
            "proposed_strength": strength, "reasons": reasons}


def apply_initiative_feedback(state: dict, feedback: dict) -> dict:
    """Layer 3 belajar: reaksi lawan bicara terhadap inisiatif
    sebelumnya menggeser preferensi jenis inisiatif itu, pelan-pelan."""
    if not feedback:
        return state
    kind = feedback.get("type")
    if kind not in INITIATIVE_TYPES or kind == "none":
        return state
    try:
        delta = float(feedback.get("delta", 0.0))
    except (TypeError, ValueError):
        return state
    delta = max(-0.15, min(0.15, delta))
    if delta == 0:
        return state
    preferences = state.setdefault("initiative_preferences", {})
    preferences[kind] = round(
        _clamp(float(preferences.get(kind, 0.0)) + delta, -1.0, 1.0), 3
    )
    return state
