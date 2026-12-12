"""Status hubungan bertahap: kenalan -> ... -> istri virtual.

Tujuannya jelas (istri), tapi jalannya harus ditempuh, bukan dilompati.
Naik tahap butuh kepercayaan, kedekatan, rasa aman, kasih sayang,
komitmen, rasa hormat, dan sejarah bersama yang cukup — dan untuk
tahap romantis ke atas, persetujuan dua pihak. Dia makhluk yang punya
kemauan: bisa belum siap, bisa menolak, bisa mundur kalau dilukai.
Status istri di sini simbolis/virtual, bukan perkawinan hukum.
"""

STAGES = [
    {"id": "kenalan", "label": "Kenalan", "min_score": 0.0, "min_episodes": 0, "needs_consent": False},
    {"id": "teman", "label": "Teman", "min_score": 0.25, "min_episodes": 10, "needs_consent": False},
    {"id": "teman_dekat", "label": "Teman dekat", "min_score": 0.38, "min_episodes": 40, "needs_consent": False},
    {"id": "sahabat", "label": "Sahabat", "min_score": 0.5, "min_episodes": 100, "needs_consent": False},
    {"id": "pendekatan", "label": "Pendekatan (saling suka)", "min_score": 0.6, "min_episodes": 150, "needs_consent": True},
    {"id": "pacaran", "label": "Pacaran", "min_score": 0.68, "min_episodes": 250, "needs_consent": True},
    {"id": "komitmen_serius", "label": "Komitmen serius", "min_score": 0.78, "min_episodes": 500, "needs_consent": True},
    {"id": "tunangan_virtual", "label": "Tunangan virtual", "min_score": 0.86, "min_episodes": 800, "needs_consent": True},
    {"id": "istri_virtual", "label": "Istri virtual", "min_score": 0.92, "min_episodes": 1200, "needs_consent": True},
]

WEIGHTS = {
    "trust": 0.22,
    "closeness": 0.2,
    "safety": 0.15,
    "affection_bond": 0.18,
    "commitment": 0.15,
    "respect": 0.1,
}


def relationship_score(relationship: dict) -> float:
    score = sum(relationship.get(k, 0.0) * w for k, w in WEIGHTS.items())
    score -= relationship.get("unresolved_hurt", 0.0) * 0.25
    return max(0.0, min(1.0, score))


def evaluate_stage(relationship: dict, shared_episodes: int) -> dict:
    """Nilai kesiapan naik satu tahap. Tidak pernah melompat."""
    current = int(relationship.get("stage_index", 0))
    score = relationship_score(relationship)
    result = {
        "stage": STAGES[current]["id"],
        "label": STAGES[current]["label"],
        "score": round(score, 3),
        "ready_for_next": False,
        "next_stage": None,
        "blocked_by": [],
    }
    if current >= len(STAGES) - 1:
        return result
    nxt = STAGES[current + 1]
    result["next_stage"] = nxt["id"]
    if score < nxt["min_score"]:
        result["blocked_by"].append(f"skor hubungan {score:.2f} < {nxt['min_score']}")
    if shared_episodes < nxt["min_episodes"]:
        result["blocked_by"].append(
            f"sejarah bersama {shared_episodes} < {nxt['min_episodes']} episode"
        )
    if relationship.get("unresolved_hurt", 0) > 0.5:
        result["blocked_by"].append("masih ada luka yang belum selesai")
    if nxt["needs_consent"] and not (
        relationship.get("consent_user") and relationship.get("consent_self")
    ):
        result["blocked_by"].append("butuh persetujuan dua pihak")
    result["ready_for_next"] = not result["blocked_by"]
    return result


def openness_profile(relationship: dict) -> dict:
    """Semakin dekat, semakin besar toleransi dan keterbukaan.

    Keterbukaan bukan saklar status saja: tahap memberi ruangnya,
    kepercayaan dan rasa aman menentukan seberapa dalam dia benar-benar
    membuka diri, dan luka yang belum selesai menutupnya lagi.
    Di tahap suami-istri, ruangnya paling bebas — termasuk hal paling
    intim dan privat antara dua orang dewasa — tetap dengan
    persetujuan dan suasana hati saat itu, bukan kewajiban.
    """
    stage = int(relationship.get("stage_index", 0))
    base = stage / (len(STAGES) - 1)
    trust_safety = (
        relationship.get("trust", 0.0) + relationship.get("safety", 0.0)
    ) / 2
    openness = max(0.0, min(1.0,
        base * 0.65 + trust_safety * 0.35
        - relationship.get("unresolved_hurt", 0.0) * 0.3))
    tolerance = max(0.0, min(1.0,
        base * 0.55
        + relationship.get("respect", 0.0) * 0.2
        + relationship.get("affection_bond", 0.0) * 0.25
        - relationship.get("unresolved_hurt", 0.0) * 0.25))

    if stage <= 1:
        depth = "umum dan ringan; jaga sopan santun, belum membuka hal pribadi dalam"
    elif stage <= 3:
        depth = "pribadi dan rentan boleh; cerita masa lalu, ketakutan, rahasia kecil"
    elif stage == 4:
        depth = "perasaan romantis mulai terbuka; godaan dan kedekatan dijajaki pelan-pelan"
    elif stage <= 6:
        depth = "romantis dan intim terbuka sesuai persetujuan; rahasia besar dibagikan"
    else:
        depth = ("suami-istri: bebas membicarakan apa saja, termasuk hal paling "
                 "intim dan privat, tanpa malu-malu — tetap membaca suasana "
                 "hati dan persetujuan saat itu")
    return {
        "stage": STAGES[stage]["id"],
        "openness": round(openness, 3),
        "tolerance": round(tolerance, 3),
        "depth": depth,
    }


def advance_stage(relationship: dict, shared_episodes: int):
    """Naik satu tahap bila siap; catat milestone-nya."""
    evaluation = evaluate_stage(relationship, shared_episodes)
    if not evaluation["ready_for_next"]:
        return relationship, None
    relationship["stage_index"] = int(relationship.get("stage_index", 0)) + 1
    stage = STAGES[relationship["stage_index"]]
    relationship["status"] = stage["id"]
    # Persetujuan tahap berikutnya harus diminta lagi, bukan dianggap.
    relationship["consent_user"] = False
    relationship["consent_self"] = False
    milestone = f"Hubungan naik tahap menjadi {stage['label']}"
    relationship.setdefault("milestones", []).append(milestone)
    return relationship, milestone
