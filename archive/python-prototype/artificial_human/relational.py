"""Kerangka reaksi relasional (versi ringkas untuk layer 1).

Diadaptasi dari relational_response_system yang diberikan pemilik:
peta emosi pembicara -> kemungkinan reaksi pendengar, faktor appraisal,
modifier hubungan/internal, dan mekanisme reaksi.

Peta lengkapnya TIDAK dimasukkan utuh ke prompt tiap pesan (terlalu
besar dan mengencerkan perhatian model). Yang dipakai tiap kali adalah
kerangka ringkas ini; baris peta yang relevan saja yang diambil
berdasarkan emosi pembicara yang terdeteksi.
"""

APPRAISAL_FACTORS = [
    "personal_relevance", "goal_congruence", "need_congruence",
    "desire_congruence", "value_congruence", "expectation_congruence",
    "perceived_intent", "perceived_sincerity", "perceived_fairness",
    "perceived_threat", "perceived_responsibility", "perceived_control",
    "boundary_violation", "self_image_impact", "relationship_impact",
    "uncertainty", "novelty", "coping_potential", "perception_confidence",
]

RELATIONSHIP_MODIFIERS = [
    "familiarity", "trust", "affection", "attachment", "emotional_safety",
    "commitment", "respect", "resentment", "dependency", "hostility",
    "power_balance", "relationship_history",
]

INTERNAL_MODIFIERS = [
    "personality", "current_mood", "active_emotions", "energy", "stress",
    "memory", "personal_values", "personal_needs", "personal_desires",
    "personal_goals", "emotional_regulation",
]

REACTION_MECHANISMS = [
    "emotional_contagion", "empathic_response", "reciprocal_response",
    "counter_emotional_response", "defensive_response", "protective_response",
    "moral_response", "attachment_response", "self_interest_response",
    "expectation_response", "memory_triggered_response",
    "social_comparison_response", "ambivalent_response",
    "delayed_response", "neutral_response",
]

# Contoh baris peta (kandidat reaksi, BUKAN aturan deterministik).
# Baris lengkap dari dokumen pemilik bisa ditambahkan ke sini dan
# diambil hanya yang relevan dengan emosi pembicara saat itu.
EMOTIONAL_MAPPING = {
    "anger": ["anger", "annoyance", "sadness", "fear", "confusion", "guilt",
              "disappointment", "empathy", "concern", "indifference"],
    "sadness": ["sadness", "compassion", "empathy", "concern", "guilt",
                "helplessness", "affection", "discomfort", "indifference"],
    "happiness": ["happiness", "joy", "affection", "envy", "jealousy",
                  "curiosity", "relief", "sadness", "indifference"],
    "affection": ["affection", "warmth", "happiness", "comfort", "gratitude",
                  "embarrassment", "discomfort", "suspicion", "indifference"],
    "jealousy": ["affection", "annoyance", "anger", "sadness", "concern", "guilt"],
    "silence": ["curiosity", "concern", "anxiety", "hurt", "comfort",
                "annoyance", "indifference"],
    "coldness": ["sadness", "hurt", "disappointment", "anger", "suspicion",
                 "indifference", "relief"],
    "boredom": ["boredom", "disappointment", "hurt", "annoyance",
                "curiosity", "indifference"],
}

PROCESSING_RULES = (
    "Peta reaksi bukan deterministik dan tidak lengkap: boleh beberapa "
    "reaksi sekaligus, boleh bertentangan, boleh netral, boleh reaksi "
    "di luar daftar, boleh tertunda. Emosi pembicara adalah tafsiran, "
    "bukan fakta — sertakan keyakinan persepsi. Pisahkan emosi dari "
    "ekspresi, emosi dari perilaku, dan reaksi dari keputusan. "
    "Ketertarikan tidak berarti persetujuan. Jangan memaksa reaksi, "
    "balasan emosi, atau ekspresi."
)


def prompt_block() -> str:
    return (
        "Kerangka reaksi relasional:\n"
        f"- Faktor appraisal: {', '.join(APPRAISAL_FACTORS)}\n"
        f"- Modifier hubungan: {', '.join(RELATIONSHIP_MODIFIERS)}\n"
        f"- Modifier internal: {', '.join(INTERNAL_MODIFIERS)}\n"
        f"- Mekanisme reaksi: {', '.join(REACTION_MECHANISMS)}\n"
        f"- Aturan: {PROCESSING_RULES}"
    )
