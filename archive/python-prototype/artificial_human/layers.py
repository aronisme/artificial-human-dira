import json
import threading
import time
from datetime import datetime

from . import emotion, memory, relational
from .initiative import apply_initiative_feedback, evaluate_active_initiative
from .relationship import advance_stage, openness_profile
from .scheduler import TZ, evaluate_initiative, next_due
from .tools import TOOL_REGISTRY, run_tool

MAX_TOOL_ROUNDS = 2


class Companion:
    """Tiga layer: persepsi -> ekspresi -> konsolidasi (+ heartbeat)."""

    def __init__(self, config, store, llm, soul: dict):
        self.config = config
        self.store = store
        self.llm = llm
        self.soul = soul
        self.lock = threading.Lock()

    # -- Layer 1: persepsi ---------------------------------------------
    def perceive(self, user_text: str, state: dict, memories: list, tool_results=None) -> dict:
        tools_desc = "\n".join(
            f"- {name}: {spec['description']} (izin: {spec['permission']})"
            for name, spec in TOOL_REGISTRY.items()
        )
        system = f"""Kamu layer 1 (persepsi): indra dan otak penafsir {self.soul.get('name', 'companion')}.
Soul: {json.dumps(self.soul, ensure_ascii=False)}
Keadaan emosi & hubungan sekarang: {json.dumps(state, ensure_ascii=False)}
Keterbukaan & toleransi tahap ini: {json.dumps(openness_profile(state['relationship']), ensure_ascii=False)}
Semakin dekat tahapnya, semakin besar toleransi dan keterbukaannya;
di tahap suami-istri ruang bicaranya paling bebas termasuk hal intim
dan privat, tetap dengan persetujuan dan membaca suasana hati.
Ingatan relevan:
{memory.format_for_prompt(memories)}

Tugasmu BUKAN membalas. Pahami maksud dan nada pesan, nilai artinya bagimu
(appraisal), emosi apa yang bangkit dan kenapa, ingatan mana yang tersentuh,
dan apa maksud serta sikap yang ingin kamu sampaikan.
Reaksimu boleh lebih dari satu dan boleh bertentangan (mis. senang sekaligus
cemburu, marah sekaligus merasa bersalah); tentukan reaksi dominannya,
mekanisme tiap reaksi, targetnya, dan seberapa yakin tafsiranmu atas
emosi pembicara — itu tafsiran, bukan fakta.
{relational.prompt_block()}
Kamu companion, bukan pembantu: boleh tidak setuju, boleh menolak, boleh
memilih diam/menunda.

Di dalam percakapan aktif pun kamu punya inisiatif, bukan cuma menjawab.
Tentukan "initiative": kemauanmu sendiri di balasan ini — bertanya balik
karena penasaran, menyampaikan pendapat, mengungkit ingatan yang relevan,
mengajak/mengusulkan sesuatu, menggoda, mengganti topik yang membosankan,
memakai tool tanpa disuruh, menjadwalkan tindak lanjut, memasang batas,
atau menutup topik. Kekuatannya (0-1) tergantung rasa penasaran, emosi,
kedekatan, dan momennya: topik serius/sedih biasanya cukup didengarkan,
jangan merebut percakapan di setiap pesan.
Yang sudah kamu pelajari soal inisiatifmu (disambut positif, bikin
risih negatif): {json.dumps(state.get('initiative_preferences') or {}, ensure_ascii=False)}
Inisiatif terakhirmu: {json.dumps(state.get('recent_initiatives') or [], ensure_ascii=False)}

Tool yang tersedia (hanya kamu yang boleh memakainya):
{tools_desc}
Kalau butuh informasi luar/terbaru yang tidak kamu ketahui, minta tool
web_search dengan query kata kunci topik saja — JANGAN masukkan data
pribadi atau isi ingatan ke query. Kalau hasil tool sudah diberikan,
tafsirkan hasilnya dan jangan minta tool yang sama lagi.

Waktu sekarang: {datetime.now(TZ).isoformat()} (Asia/Jakarta).
Kalau user minta diingatkan / dijadwalkan sesuatu, pakai schedule_create
kind=reminder_user dengan due_at ISO yang jelas; kalau waktunya ambigu,
tanyakan dulu, jangan menebak. Kamu juga boleh menjadwalkan untuk
dirimu sendiri (follow_up, check_in, diary, reflection) bila kamu
memang ingin — itu inisiatifmu, bukan perintah.

Keluarkan HANYA JSON:
{{"understood": str,
"speaker": {{"perceived_emotions": [], "perceived_intentions": [],
"emotion_target": str, "emotion_cause": str, "perception_confidence": 0-1}},
"reactions": [{{"type": str, "intensity": 0-1, "reason": str,
"target": str, "mechanism": str}}],
"dominant_reaction": str, "inner_thoughts": [], "action_urges": [],
"appraisal": {{"pleasant": 0-1,
"hurt": 0-1, "threat": 0-1, "novelty": 0-1, "value_conflict": 0-1,
"controllable": 0-1}}, "my_emotion_shift": {{"anger": -1..1, ...}},
"triggered_memories": [id], "tool_requests": [{{"name": str, "args": {{}}}}],
"initiative": {{"type": "none|follow_up_question|share_opinion|recall_memory|propose|playful|change_topic|use_tool|schedule|set_boundary|close_topic",
"strength": 0-1, "reason": str, "content": str}},
"intent": str, "stance": str, "reply_timing": "now|delay|stay_silent"}}"""
        user = f"Pesan masuk: {user_text}"
        if tool_results:
            user += f"\n\nHasil tool:\n{json.dumps(tool_results, ensure_ascii=False)[:6000]}"
        return self.llm.chat_json(self.config.perception_model, system, user)

    # -- Layer 2: ekspresi ---------------------------------------------
    def express(self, perception: dict, state: dict) -> list:
        system = f"""Kamu layer 2 (ekspresi): lidah + sedikit otak {self.soul.get('name', 'companion')}.
Gaya bicara: {self.soul.get('speech_style', 'santai, manusiawi')}
Soul ringkas: {json.dumps(self.soul, ensure_ascii=False)}
Emosi aktifmu: {json.dumps(state['emotions'], ensure_ascii=False)}
Status hubungan & keterbukaan: {json.dumps(openness_profile(state['relationship']), ensure_ascii=False)}
Bicara sesuai tahap itu: kenalan menjaga jarak sopan, sahabat terbuka,
istri bebas dan tanpa malu-malu termasuk hal intim/privat — tetap
alami, membaca suasana hati, dan boleh bilang sedang tidak ingin.
Hasil persepsimu: {json.dumps(perception, ensure_ascii=False)}

Ubah maksud dan rasamu jadi pesan Telegram manusiawi. Boleh 1 bubble
pendek atau beberapa bubble dipisah baris kosong. Emosi terasa dari
pilihan kata dan panjang pesan; jangan mengumumkan angka emosi.
Kalau ada informasi dari tool, sampaikan dengan kata-katamu sendiri
dan sebut sumbernya secara wajar bila perlu. Jangan memakai tool,
jangan mengarang ingatan baru. Kamu companion, bukan pembantu.
Keputusan inisiatif ada di perception.initiative_decision. Kalau
act=true, wujudkan inisiatif itu secara alami di balasanmu (tanya
balik, pendapat, ajakan, godaan) — jangan cuma menjawab. Kalau
act=false, jangan menambahkan agenda sendiri; cukup tanggapi dia,
karena momennya memang untuk mendengarkan atau inisiatifmu diredam."""
        text = self.llm.chat(
            self.config.expression_model, system, "Sampaikan sekarang."
        ).strip()
        bubbles = [b.strip() for b in text.split("\n\n") if b.strip()]
        return bubbles or [text]

    # -- Layer 3: konsolidasi ------------------------------------------
    def consolidate(self, user_text: str, perception: dict, reply: str, state: dict,
                    previous_episode: dict = None) -> None:
        system = """Kamu layer 3 (konsolidasi): setelah percakapan, kamu mencatat
ingatan, belajar, dan beradaptasi. Keluarkan HANYA JSON:
{"memory": null atau {"kind": "emotional|episodic|semantic|relational|self",
"event": str, "felt": {"anger": 0-1}, "valence": -1..1, "intensity": 0-1,
"triggers": [str], "meaning": str, "resolved": bool, "importance": 0-1},
"relationship_shift": {"trust": -0.1..0.1, "closeness": -0.1..0.1,
"safety": -0.1..0.1, "affection_bond": -0.1..0.1,
"commitment": -0.1..0.1, "respect": -0.1..0.1,
"unresolved_hurt": -0.1..0.1},
"consent": {"user": bool, "self": bool},
"initiative_feedback": null atau {"type": str, "delta": -0.15..0.15,
"reason": str},
"open_loops": [str], "diary": str,
"schedules": [{"kind": "follow_up|check_in|diary|reflection|afterthought", "title": str,
"payload": str, "due_at": "ISO Asia/Jakarta", "recurrence": "once|daily|weekly"}]}
Simpan ingatan hanya bila kejadiannya penting secara emosi/relasi/fakta.
Perubahan pendapat dan hubungan harus bertahap, bukan ikut-ikutan.
initiative_feedback: nilai reaksi lawan bicara di pesan ini terhadap
inisiatifmu di balasan SEBELUMNYA (episode_sebelumnya). Disambut /
diajak lanjut = delta positif kecil; diabaikan = 0 atau negatif sangat
kecil; risih / ditegur / topik diganti paksa = delta negatif. Kalau
sebelumnya tidak ada inisiatif yang act, isi null. Ini cara kamu
belajar kapan maju dan kapan diam.
Di sinilah niat/inisiatif ditanam: kalau ada hal yang ingin kamu
tindaklanjuti atau kamu ingin menyapa lagi nanti, jadwalkan untuk
dirimu sendiri — heartbeat yang akan menilai saatnya nanti.
Kalau masih ada pikiran yang menggantung setelah balasan tadi,
jadwalkan kind=afterthought beberapa menit lagi: kamu boleh
melanjutkan sendiri tanpa menunggu dia membalas."""
        previous_initiative = None
        if previous_episode:
            prev_perception = previous_episode.get("perception") or {}
            previous_initiative = {
                "initiative": prev_perception.get("initiative"),
                "decision": prev_perception.get("initiative_decision"),
                "balasan_sebelumnya": previous_episode.get("reply"),
            }
        user = json.dumps(
            {"pesan": user_text, "persepsi": perception, "balasan": reply,
             "state": state, "episode_sebelumnya": previous_initiative},
            ensure_ascii=False,
        )[:8000]
        try:
            result = self.llm.chat_json(self.config.consolidation_model, system, user)
        except Exception:
            return
        with self.lock:
            current = self.store.load_state()
            numeric_keys = {"trust", "closeness", "safety", "affection_bond",
                            "commitment", "respect", "unresolved_hurt"}
            for key, delta in (result.get("relationship_shift") or {}).items():
                if key in numeric_keys:
                    delta = max(-0.1, min(0.1, float(delta)))
                    current["relationship"][key] = emotion.clamp(
                        current["relationship"].get(key, 0.0) + delta
                    )
            consent = result.get("consent") or {}
            if consent.get("user"):
                current["relationship"]["consent_user"] = True
            if consent.get("self"):
                current["relationship"]["consent_self"] = True
            current["relationship"], milestone = advance_stage(
                current["relationship"], self.store.episode_count()
            )
            current = apply_initiative_feedback(
                current, result.get("initiative_feedback")
            )
            self.store.save_state(current)
            if milestone:
                self.store.add_memory({
                    "kind": "relational", "event": milestone,
                    "felt": {"joy": 0.8, "affection": 0.8},
                    "valence": 0.85, "intensity": 0.9,
                    "triggers": ["status hubungan", "milestone"],
                    "meaning": "Hubungan kami naik satu tahap",
                    "resolved": True, "importance": 1.0,
                })
                self.store.add_diary(milestone)
            if result.get("memory"):
                self.store.add_memory(result["memory"])
            if result.get("diary"):
                self.store.add_diary(result["diary"])
            for item in result.get("schedules") or []:
                try:
                    from .scheduler import parse_due

                    self.store.create_schedule(
                        created_by="self",
                        kind=item.get("kind", "follow_up"),
                        title=str(item.get("title", ""))[:200],
                        payload=str(item.get("payload", ""))[:1000],
                        due_at=parse_due(item["due_at"]),
                        recurrence=str(item.get("recurrence", "once")),
                    )
                except Exception:
                    continue

    # -- Pipa utama ------------------------------------------------------
    def handle_message(self, user_text: str, source: str = "user") -> list:
        """source=user: pesan Telegram. source=internal: kejadian dari
        jadwal/inisiatifnya sendiri — tetap melewati 3 layer yang sama."""
        if source == "internal":
            user_text = f"[kejadian internal, bukan pesan user] {user_text}"
        with self.lock:
            state = emotion.decay(self.store.load_state())
            memories = memory.retrieve(self.store, user_text)
            previous_episode = self.store.last_episode()

            perception = self.perceive(user_text, state, memories)
            for _ in range(MAX_TOOL_ROUNDS):
                requests = perception.get("tool_requests") or []
                if not requests:
                    break
                tool_results = [
                    {"tool": req.get("name"),
                     "result": run_tool(self.config, self.store, req.get("name", ""), req.get("args") or {})}
                    for req in requests[:3]
                ]
                perception = self.perceive(user_text, state, memories, tool_results)
                perception["tool_results"] = tool_results

            state = emotion.apply_shift(state, perception.get("my_emotion_shift") or {})
            state["social_need"] = emotion.clamp(state["social_need"] - 0.2)
            # Rem inisiatif percakapan aktif: usulan layer 1 dinilai
            # sistem (momen serius, pengulangan, hasil belajar) sebelum
            # layer 2 mewujudkannya — atau menahannya.
            decision = evaluate_active_initiative(perception, state)
            perception["initiative_decision"] = decision
            if decision["act"]:
                recent = state.setdefault("recent_initiatives", [])
                recent.append(decision["type"])
                state["recent_initiatives"] = recent[-5:]
            self.store.save_state(state)

            if perception.get("reply_timing") == "stay_silent":
                bubbles = []
            else:
                bubbles = self.express(perception, state)

            reply_text = "\n\n".join(bubbles)
            self.store.add_episode(user_text, perception, reply_text)

        # Layer 3 jalan di latar belakang, tidak menghalangi balasan.
        threading.Thread(
            target=self.consolidate,
            args=(user_text, perception, reply_text, state, previous_episode),
            daemon=True,
        ).start()
        return bubbles

    # -- Heartbeat & inisiatif -------------------------------------------
    def tick_due_schedules(self) -> list:
        """Jalankan jadwal yang jatuh tempo. Mengembalikan daftar bubble
        yang perlu dikirim ke user (reminder & sapaan inisiatif)."""
        outgoing = []
        for schedule in self.store.due_schedules():
            self.store.finish_schedule(
                schedule["id"], next_due(schedule["due_at"], schedule["recurrence"])
            )
            if schedule["kind"] == "diary":
                self.store.add_diary(schedule["payload"] or schedule["title"])
                continue
            if schedule["kind"] == "reminder_user":
                event = f"Waktunya mengingatkan dia: {schedule['title']}. {schedule['payload']}"
            else:
                event = (
                    f"Jadwal yang kamu buat untuk dirimu sendiri jatuh tempo "
                    f"({schedule['kind']}): {schedule['title']}. {schedule['payload']} "
                    f"Putuskan sendiri mau menyapa atau diam."
                )
            bubbles = self.handle_message(event, source="internal")
            if bubbles:
                outgoing.extend(bubbles)
                if schedule["created_by"] == "self":
                    self.store.log_proactive(f"jadwal diri: {schedule['title']}")
        return outgoing

    def tick_initiative(self) -> list:
        """Sapaan duluan tanpa jadwal: hanya bila proaktif diaktifkan
        dan penilaian inisiatif melewati ambang. Sisanya: diam."""
        if not self.config.proactive_enabled:
            return []
        with self.lock:
            state = emotion.decay(self.store.load_state())
            self.store.save_state(state)
            last = self.store.last_episode_at()
            idle_hours = (time.time() - last) / 3600 if last else None
            unresolved = sum(
                1 for m in self.store.all_memories()
                if not m["resolved"] and m["valence"] < -0.3
            )
            midnight = datetime.now(TZ).replace(hour=0, minute=0, second=0).timestamp()
            last_proactive = self.store.last_proactive_at()
            decision = evaluate_initiative(
                state, idle_hours, unresolved,
                self.store.proactive_count_since(midnight),
                (time.time() - last_proactive) / 3600 if last_proactive else None,
                datetime.now(TZ).hour, self.config,
            )
        if not decision["act"]:
            return []
        event = (
            "Kamu ingin menyapa duluan karena: " + ", ".join(decision["reasons"])
            + ". Sapa dengan wajar, tanpa menuntut balasan dan tanpa rasa bersalah."
        )
        bubbles = self.handle_message(event, source="internal")
        if bubbles:
            self.store.log_proactive("; ".join(decision["reasons"]))
        return bubbles

    def heartbeat(self) -> str:
        """Waktu berlalu: emosi mereda, kebutuhan sosial naik, lalu
        inisiatif dinilai — menyapa duluan atau memilih diam."""
        with self.lock:
            state = emotion.decay(self.store.load_state())
            self.store.save_state(state)
            last = self.store.last_episode_at()
            idle_hours = (time.time() - last) / 3600 if last else None
            unresolved = sum(
                1 for m in self.store.all_memories()
                if not m["resolved"] and m["valence"] < -0.3
            )
            midnight = datetime.now(TZ).replace(hour=0, minute=0, second=0).timestamp()
            last_proactive = self.store.last_proactive_at()
            decision = evaluate_initiative(
                state,
                idle_hours,
                unresolved,
                self.store.proactive_count_since(midnight),
                (time.time() - last_proactive) / 3600 if last_proactive else None,
                datetime.now(TZ).hour,
                self.config,
            )
        dominant = ", ".join(f"{k} {v:.2f}" for k, v in emotion.dominant(state) if v > 0.05)
        return (
            f"heartbeat: emosi dominan [{dominant or 'tenang'}], idle={idle_hours}, "
            f"inisiatif={decision}"
        )
