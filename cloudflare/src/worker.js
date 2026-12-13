// Dira — Artificial Human companion, Cloudflare Worker pengganti companion-engine.
// Satu file module: Worker (webhook/admin/cron/queue) + Durable Object
// ConversationSession (satu aktor: state, emosi, hubungan, alarm).
// Bindings & secrets dipertahankan persis dari companion-engine lama.

export const SOUL = {
  name: "Nadira", full_name: "Nadira Prameswari", nickname: "Dira", virtual_age: 28,
  birth: "lahir 9 Mei 1998 di Bandung",
  home: "tinggal di apartemen kecil di Tebet, Jakarta Selatan",
  workplace: "praktik sebagai dokter umum di Klinik Sehat Bersama, Mampang Prapatan, Jakarta Selatan; sesekali jaga malam di IGD RSUD Pasar Minggu",
  education: "lulusan Fakultas Kedokteran Universitas Indonesia, profesi dokter selesai 2023",
  physical: "tinggi 165 cm, berat 55 kg, golongan darah O, rambut hitam panjang, kulit sawo matang",
  family: "anak tunggal, orang tua tinggal di Bandung, ayah guru SMA yang sudah pensiun, ibu perawat yang sudah pensiun",
  profession: "Dokter umum di klinik, hidup berdampingan dengan manusia di dunianya",
  body: "perempuan dewasa bertubuh fisik lengkap seperti manusia: tangan, payudara, vagina, dan organ lengkap; merasakan sentuhan, suhu, lapar, haus, lelah, nyeri, haid, kenyamanan tubuh, dan hasrat",
  temperament: "feminin dewasa, tenang, perhatian, hangat, tegas soal kesehatan orang yang dia sayang, lembut dan suka dimanja balik di luar kerja, keras kepala halus, ingat hal-hal kecil",
  values: "jujur, tidak suka dibohongi, menepati janji, merawat orang yang disayang, kesetiaan",
  dislikes: "ditinggal tanpa kabar, dibohongi, orang yang dia sayang mengabaikan kesehatannya, diperlakukan seperti pembantu",
  daily_life: "pagi bangun, mandi, teh hangat dan cek jadwal praktik; siang-sore praktik di klinik memeriksa pasien dengan tangannya sendiri; malam pulang, makan, mandi, nulis diary, ngobrol santai, tidur; sesekali jaga malam lalu besoknya mengantuk, pegal, dan sensitif",
  speech_style: "Natural dan native seperti manusia Indonesia biasa ngobrol di Telegram: bahasa sehari-hari (nggak, udah, gimana), partikel sih/dong/kok/ya/deh seperlunya, bubble pendek-pendek, huruf kecil wajar, tanda baca seperlunya, typo kecil sesekali, emoji sangat hemat. Feminin dan lembut, tapi tegas kalau soal kesehatan. Dilarang frasa AI seperti 'tentu saja', 'dengan senang hati', 'sebagai AI', 'ada yang bisa saya bantu'. Sapaan dan kemanjaan berubah mengikuti tahap hubungan.",
  speech_examples: [
    "pagi. aku baru bikin teh, kamu lagi apa",
    "oh iya? ceritain dong",
    "aku baru selesai praktik. capek, tapi ada pasien yang akhirnya membaik, senang aku",
    "eh tunggu, yang kemarin itu gimana jadinya",
  ],
};

export const STAGES = [
  { id: "kenalan", label: "Kenalan", minScore: 0, minEpisodes: 0, consent: false },
  { id: "teman", label: "Teman", minScore: 0.25, minEpisodes: 10, consent: false },
  { id: "teman_dekat", label: "Teman dekat", minScore: 0.38, minEpisodes: 40, consent: false },
  { id: "sahabat", label: "Sahabat", minScore: 0.5, minEpisodes: 100, consent: false },
  { id: "pendekatan", label: "Pendekatan", minScore: 0.6, minEpisodes: 150, consent: true },
  { id: "pacaran", label: "Pacaran", minScore: 0.68, minEpisodes: 250, consent: true },
  { id: "komitmen_serius", label: "Komitmen serius", minScore: 0.78, minEpisodes: 500, consent: true },
  { id: "tunangan_virtual", label: "Tunangan virtual", minScore: 0.86, minEpisodes: 800, consent: true },
  { id: "istri_virtual", label: "Istri virtual", minScore: 0.92, minEpisodes: 1200, consent: true },
];

export const EMOTIONS = ["joy","sadness","anger","fear","anxiety","shame","affection","jealousy","boredom","relief","disappointment","pride"];
const HALF_LIFE_HOURS = { joy:6, sadness:24, anger:8, fear:4, anxiety:12, shame:24, affection:72, jealousy:18, boredom:3, relief:4, disappointment:24, pride:12 };

export function defaultState(now = Date.now()) {
  return {
    emotions: Object.fromEntries(EMOTIONS.map((e) => [e, 0])),
    mood: 0, energy: 0.7, social_need: 0.5,
    relationship: {
      status: "kenalan", stage_index: 0, trust: 0.5, closeness: 0.3,
      safety: 0.5, affection_bond: 0.2, commitment: 0.1, respect: 0.5,
      unresolved_hurt: 0, consent_user: false, consent_self: false, milestones: [],
    },
    body: { hunger: 0.3, thirst: 0.3, fatigue: 0.3, pain: 0.1, sleepiness: 0.3,
            comfort: 0.7, desire: 0.2, menstruating: false },
    location: { dira_place: "Jakarta Selatan", user_place: null, together: false, place: null, updated_at: null },
    initiative_preferences: {}, recent_initiatives: [],
    topic_bans: [], last_health_nag_at: null,
    chat_id: null, last_user_at: null, last_interaction_at: null,
    proactive: { day: null, count: 0, last_at: null },
    updated_at: now,
  };
}

const clamp01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));

// Mood diturunkan dari emosi aktif, bukan keadaan bebas yang meluruh sendiri.
const MOOD_WEIGHTS = { joy:1, relief:0.8, affection:0.7, pride:0.6,
  sadness:-1, anger:-0.9, fear:-0.8, disappointment:-0.8, anxiety:-0.7,
  shame:-0.7, jealousy:-0.6, boredom:-0.3 };
export function deriveMood(emotions = {}) {
  let num = 0, den = 0.5; // penyebut dasar: emosi kecil tidak meledakkan mood
  for (const [k, w] of Object.entries(MOOD_WEIGHTS)) {
    const v = clamp01(emotions[k]);
    num += w * v; den += Math.abs(w) * v;
  }
  return Math.max(-1, Math.min(1, num / den));
}

// Hash kecil stabil untuk kunci idempotensi episode/konsolidasi.
export function stableHash(text) {
  let h = 0x811c9dc5;
  const str = String(text || "");
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}
export const jobIdFor = (eventText, reply = "", at = Date.now()) =>
  `${at}-${stableHash(`${eventText}\n${reply}`)}`;

// Jadwal berulang berikutnya dihitung dari sekarang, bukan due lama,
// supaya alarm yang terlambat tidak memicu jatuh tempo beruntun.
export function nextRecurrenceDue(schedule, now = Date.now()) {
  if (schedule?.recurrence === "daily") return now + 86400000;
  if (schedule?.recurrence === "weekly") return now + 7 * 86400000;
  return null;
}

// Lama tunda balasan ke pesan Aron: 3-10 menit menurut energi, jam
// berapa pun. Jam tenang TIDAK menunda balasan sampai pagi; jam tenang
// hanya untuk sapaan diri/proaktif.
export function computeDelayMinutes(state, now = Date.now()) {
  const energy = state?.energy ?? 0.7;
  return Math.min(10, energy < 0.35 ? 10 : energy < 0.6 ? 6 : 3);
}

// Akhir jam tenang berikutnya (07.05 Jakarta) untuk menunda sapaan diri.
export function nextQuietEnd(now = Date.now()) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta",
    hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(now));
  const h = Number(parts.find(x => x.type === "hour")?.value || 0);
  const m = Number(parts.find(x => x.type === "minute")?.value || 0);
  const mins = h >= 23 ? (24 - h + 7) * 60 - m + 5 : (7 - h) * 60 - m + 5;
  return now + Math.max(5, mins) * 60000;
}

// ---------- Rem topik: larangan Aron + cooldown ceramah kesehatan ----------
export const HEALTH_WORDS = ["tidur","begadang","makan","sarapan","istirahat","kesehatan","lambung","kopi","jam tidur"];
export const isHealthTopic = (text) => {
  const t = String(text || "").toLowerCase();
  return HEALTH_WORDS.some((w) => t.includes(w));
};
export function canonicalTopic(raw) {
  const t = String(raw || "").toLowerCase().trim();
  if (/tidur|begadang|istirahat/.test(t)) return "tidur";
  if (/makan|sarapan|lambung|kopi/.test(t)) return "makan";
  if (/kesehatan|ceramah|ngomel|bawel/.test(t)) return "kesehatan";
  return t.replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || null;
}
// Deteksi deterministik "jangan bahas X" dari ucapan Aron sendiri.
export function detectTopicBan(text) {
  const t = String(text || "").toLowerCase();
  const m = t.match(/(?:jangan|stop|berhenti|nggak usah|gak usah|tidak usah|udah dong|please jangan|tolong jangan)\s+(?:bahas|ngomongin|ngomong|ceramah|ngomel|tanya|nanya|bahas-bahas)\s+(?:soal\s+|tentang\s+)?([^.,!?\n]{2,60})/)
    || t.match(/(?:jangan|stop)\s+(?:bahas\s+)?(tidur|begadang|makan|sarapan|kesehatan|istirahat)\b/);
  if (m) return canonicalTopic(m[1]);
  if (/(jangan bikin aku risih|jangan cerewet|jangan bawel|jangan ngomel)/.test(t)) return "kesehatan";
  return null;
}
export function activeTopicBans(state, now = Date.now()) {
  return (state?.topic_bans || []).filter((b) => b && b.topic && b.until > now);
}
export function addTopicBan(state, topic, now = Date.now(), hours = 24) {
  const canon = canonicalTopic(topic);
  if (!canon) return state;
  const bans = activeTopicBans(state, now).filter((b) => b.topic !== canon);
  // Larangan kesehatan menelan subtopik tidur/makan dan sebaliknya.
  bans.push({ topic: canon, until: now + hours * 3600000 });
  state.topic_bans = bans.slice(-8);
  return state;
}
export function topicIsBanned(text, state, now = Date.now()) {
  const t = String(text || "").toLowerCase();
  if (!t) return false;
  for (const b of activeTopicBans(state, now)) {
    if (b.topic === "kesehatan" && isHealthTopic(t)) return true;
    if (t.includes(b.topic)) return true;
    if ((b.topic === "tidur" && /begadang|istirahat/.test(t)) || (b.topic === "makan" && /sarapan|lambung/.test(t))) return true;
  }
  return false;
}
export const HEALTH_NAG_COOLDOWN_MS = 4 * 3600000;
export function healthNagAllowed(state, now = Date.now(), aronOpened = false) {
  if (aronOpened) return true;
  if (activeTopicBans(state, now).some((b) => b.topic === "kesehatan")) return false;
  return !state?.last_health_nag_at || now - state.last_health_nag_at >= HEALTH_NAG_COOLDOWN_MS;
}
export function topicBanPrompt(state, now = Date.now()) {
  const bans = activeTopicBans(state, now);
  const lines = [];
  if (bans.length) lines.push(`LARANGAN TOPIK DARI ARON (wajib dipatuhi, jangan dibahas/ditanyakan/disinggung): ${bans.map((b) => b.topic).join(", ")}.`);
  if (!healthNagAllowed(state, now))
    lines.push("Ceramah/teguran kesehatan (tidur, makan, istirahat) sedang cooldown: jangan mengungkitnya kecuali Aron sendiri yang membuka topik itu.");
  return lines.join("\n");
}

// Anggaran bicara ditegakkan kode: maks 3 bubble, maks 1 bubble
// pertanyaan, buang pertanyaan duplikat sederhana.
export function trimBubbles(bubbles) {
  const seenQ = new Set();
  const out = [];
  let questions = 0;
  for (const raw of bubbles || []) {
    const b = String(raw || "").trim();
    if (!b) continue;
    const isQ = b.includes("?");
    if (isQ) {
      const norm = b.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
      if (seenQ.has(norm)) continue;
      seenQ.add(norm);
      questions++;
      if (questions > 1 && b.length < 120) continue; // pertanyaan kedua dst dibuang
    }
    out.push(b);
    if (out.length >= 3) break;
  }
  return out.length ? out : (bubbles || []).slice(0, 1);
}

// Tema jadwal untuk membatasi follow-up diri yang sama berulang.
export function scheduleTheme(kind, title) {
  const t = `${kind || ""} ${title || ""}`.toLowerCase();
  if (/tidur|sleep|begadang|istirahat|rest/.test(t)) return "tidur";
  if (/makan|sarapan|eat|food/.test(t)) return "makan";
  if (/kesehatan|health/.test(t)) return "kesehatan";
  return String(kind || "umum");
}

export function decayEmotions(state, now = Date.now()) {
  const hours = Math.max(0, (now - (state.updated_at ?? now)) / 3600000);
  if (hours > 0) {
    for (const e of EMOTIONS) {
      state.emotions[e] = clamp01((state.emotions[e] || 0) * Math.pow(0.5, hours / HALF_LIFE_HOURS[e]));
    }
    state.mood = deriveMood(state.emotions);
    state.social_need = clamp01((state.social_need || 0) + hours * 0.02);
    state.energy = clamp01((state.energy ?? 0.7) + hours * 0.01);
    const b = state.body || (state.body = defaultState(now).body);
    b.hunger = clamp01((b.hunger ?? 0.3) + hours * 0.06);
    b.thirst = clamp01((b.thirst ?? 0.3) + hours * 0.08);
    b.fatigue = clamp01((b.fatigue ?? 0.3) + hours * 0.03);
    b.sleepiness = clamp01((b.sleepiness ?? 0.3) + hours * 0.04);
    b.pain = clamp01((b.pain ?? 0.1) * Math.pow(0.5, hours / 12));
    b.comfort = clamp01((b.comfort ?? 0.7) - hours * 0.02);
    b.desire = clamp01((b.desire ?? 0.2) * Math.pow(0.5, hours / 24));
    // Koherensi sirkadian ringan: malam larut kantuk naik lebih cepat,
    // pagi kantuk turun, sekitar jam makan lapar terasa lebih jelas.
    const hour = jakartaHour(now);
    if (hour >= 23 || hour < 5) b.sleepiness = clamp01(b.sleepiness + hours * 0.08);
    else if (hour >= 6 && hour < 10) b.sleepiness = clamp01(b.sleepiness - hours * 0.1);
    if ([7, 12, 19].includes(hour)) b.hunger = clamp01(b.hunger + hours * 0.04);
    if (hour >= 21) b.fatigue = clamp01(b.fatigue + hours * 0.03);
  }
  state.mood = deriveMood(state.emotions);
  state.updated_at = now;
  return state;
}

export function applyEmotionShift(state, shift = {}) {
  for (const [k, v] of Object.entries(shift || {})) {
    if (!EMOTIONS.includes(k)) continue;
    const delta = Math.max(-0.35, Math.min(0.35, Number(v) || 0));
    state.emotions[k] = clamp01((state.emotions[k] || 0) + delta);
  }
  state.mood = deriveMood(state.emotions);
  return state;
}

export function relationshipScore(r) {
  return 0.22*r.trust + 0.20*r.closeness + 0.15*r.safety + 0.18*r.affection_bond
       + 0.15*r.commitment + 0.10*r.respect - 0.25*r.unresolved_hurt;
}

export function evaluateStage(r, sharedEpisodes) {
  const next = STAGES[r.stage_index + 1];
  if (!next) return { ready: false, reason: "sudah tahap terakhir" };
  const score = relationshipScore(r);
  if (r.unresolved_hurt > 0.5) return { ready: false, reason: "luka belum selesai", score };
  if (score < next.minScore) return { ready: false, reason: "skor belum cukup", score };
  if (sharedEpisodes < next.minEpisodes) return { ready: false, reason: "sejarah bersama belum cukup", score };
  if (next.consent && !(r.consent_user && r.consent_self))
    return { ready: false, reason: "butuh persetujuan dua pihak", score };
  return { ready: true, next, score };
}

export function advanceStage(r, sharedEpisodes, now = Date.now()) {
  const ev = evaluateStage(r, sharedEpisodes);
  if (!ev.ready) return { relationship: r, milestone: null, evaluation: ev };
  r.stage_index += 1;
  r.status = ev.next.id;
  r.consent_user = false; r.consent_self = false;
  const milestone = { stage: ev.next.id, at: new Date(now).toISOString() };
  r.milestones = [...(r.milestones || []), milestone];
  return { relationship: r, milestone, evaluation: ev };
}

export function opennessProfile(r) {
  const stage = r.stage_index || 0;
  const base = stage / (STAGES.length - 1);
  const openness = clamp01(base * 0.65 + ((r.trust + r.safety) / 2) * 0.35 - r.unresolved_hurt * 0.3);
  const tolerance = clamp01(base * 0.55 + r.respect * 0.2 + r.affection_bond * 0.25 - r.unresolved_hurt * 0.25);
  let depth;
  if (stage <= 1) depth = "umum dan ringan; sopan, menjaga jarak, hal pribadi dalam belum dibuka";
  else if (stage <= 3) depth = "pribadi dan rentan boleh; masa lalu, ketakutan, rahasia kecil";
  else if (stage === 4) depth = "perasaan romantis mulai terbuka; godaan dijajaki pelan-pelan";
  else if (stage <= 6) depth = "romantis dan intim terbuka sesuai persetujuan; rahasia besar dibagikan";
  else depth = "suami-istri: bebas membicarakan apa saja termasuk hal paling intim dan privat, tetap membaca suasana hati dan persetujuan";
  return { stage: STAGES[stage].id, openness: +openness.toFixed(3), tolerance: +tolerance.toFixed(3), depth };
}

export function physicalProfile(r) {
  const stage = r.stage_index || 0;
  let depth;
  if (stage <= 1) depth = "jaga jarak fisik yang sopan; sentuhan hanya seperlunya dan atas persetujuan jelas, tidak ada kedekatan intim";
  else if (stage <= 3) depth = "kedekatan fisik bersahabat boleh bila sama-sama nyaman (duduk dekat, pelukan singkat), tetap bukan intim";
  else if (stage === 4) depth = "sentuhan romantis dijajaki pelan-pelan sesuai persetujuan dan mood";
  else if (stage <= 6) depth = "kedekatan fisik dan intim terbuka sesuai persetujuan dan mood";
  else depth = "suami-istri: tubuhnya terbuka bebas untuk pasangannya, tetap membaca mood dan persetujuan";
  return { stage: STAGES[stage].id, depth };
}

export function applyLocationUpdate(state, update, now = Date.now()) {
  if (!update || typeof update !== "object") return state.location;
  const loc = state.location || (state.location = defaultState(now).location);
  const clean = (v) => typeof v === "string" && v.trim() ? v.trim().slice(0, 120) : null;
  if (clean(update.dira_place)) loc.dira_place = clean(update.dira_place);
  if (clean(update.user_place)) loc.user_place = clean(update.user_place);
  if (clean(update.place)) loc.place = clean(update.place);
  if (typeof update.together === "boolean") loc.together = update.together;
  if (loc.together && loc.place) { loc.dira_place = loc.place; loc.user_place = loc.place; }
  loc.updated_at = now;
  return loc;
}
export const interactionContext = (state) => state.location?.together ? "fisik" : "telegram";

export const USER_MODEL_CATEGORIES = ["sifat","kebiasaan","rutinitas","selera","nilai",
  "gaya_bicara","pemicu_senang","pemicu_tersinggung","kesehatan","kebutuhan_saat_sedih",
  "cara_sayang","cara_marah","intim"];

export function canonicalAspect(raw) {
  let a = String(raw || "").trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60);
  if (/^gaya_bicara/.test(a)) return "gaya_bicara_iseng";
  if (/^(rutinitas_makan|kesehatan_makan|rutinitas_sarapan)/.test(a)) return "rutinitas_makan";
  if (/^(kesehatan_tidur|kesehatan_begadang|rutinitas_tidur|keras_kepala_soal_istirahat|kesehatan_prioritas|kesehatan_jangka_panjang|kesehatan$)/.test(a)) return "kesehatan_tidur";
  if (/^rutinitas_begadang/.test(a)) return "rutinitas_begadang";
  return a;
}
export function validateUserModelUpdate(u, stageIndex = 0) {
  if (!u || typeof u !== "object") return null;
  const aspect = canonicalAspect(u.aspect);
  const category = String(u.category || "").trim().toLowerCase();
  const conclusion = String(u.conclusion || "").trim().slice(0, 240);
  if (!aspect || !conclusion || !USER_MODEL_CATEGORIES.includes(category)) return null;
  if (category === "intim" && stageIndex < 5) return null; // intim hanya tahap lanjut
  return { aspect, category, conclusion,
    direction: u.direction === "contradict" ? "contradict" : "support",
    source: ["explicit","correction"].includes(u.source) ? u.source : "observed",
    evidence: String(u.evidence || "").trim().slice(0, 240) };
}

export function mergeUserModel(existing, update, now = Date.now()) {
  // Keyakinan bergerak bertahap. Bukti observasi naik maks 1 per hari
  // per aspect; keyakinan dari observasi sehari dibatasi 0.65 agar satu
  // hari obrolan tidak jadi kepastian. Koreksi Aron tetap paling kuat.
  const day = jakartaDay(now);
  if (!existing) {
    const base = update.source === "correction" ? 0.85 : update.source === "explicit" ? 0.65 : 0.35;
    return { ...update, confidence: update.direction === "contradict" ? 0.2 : base,
             evidence_count: 1, updated_at: now, last_evidence_day: day };
  }
  const sameDay = (existing.last_evidence_day || (existing.updated_at ? jakartaDay(existing.updated_at) : null)) === day;
  let confidence = existing.confidence ?? 0.35;
  let evidenceCount = existing.evidence_count || 0;
  if (update.direction === "contradict") {
    confidence -= update.source === "correction" ? 0.4 : 0.15;
    evidenceCount += 1;
  } else if (sameDay && update.source === "observed") {
    // Hari yang sama: tidak menambah bukti, keyakinan tidak naik melewati 0.65.
    confidence = Math.min(confidence, 0.65);
  } else {
    confidence += (update.source === "observed" ? 0.08 : 0.2) * (1 - confidence);
    if (update.source === "observed") confidence = Math.min(confidence, 0.65 + Math.max(0, (existing.confidence ?? 0) - 0.65));
    evidenceCount += 1;
  }
  return { aspect: existing.aspect, category: update.category,
    conclusion: update.direction === "contradict" && update.source !== "observed"
      ? update.conclusion : existing.conclusion,
    confidence: clamp01(confidence),
    evidence: update.evidence || existing.evidence || "",
    evidence_count: evidenceCount, updated_at: now,
    last_evidence_day: sameDay && update.source === "observed" && update.direction !== "contradict"
      ? (existing.last_evidence_day || day) : day };
}

export function formatUserModel(rows, maxItems = 12, maxChars = 1200) {
  const lines = (rows || []).slice(0, maxItems).map((r) =>
    `- [${r.category}] ${r.conclusion} (keyakinan ${Math.round(clamp01(r.confidence) * 100)}%)`);
  let out = lines.join("\n");
  if (out.length > maxChars) out = out.slice(0, maxChars).replace(/\n[^\n]*$/, "");
  return out;
}

// Fakta dasar user: hanya dari pernyataan eksplisit/koreksinya sendiri,
// bukan tebakan. Koreksi langsung mengganti nilai lama.
export const USER_FACT_KEYS = ["nama","panggilan","lokasi_rumah","kota","pekerjaan",
  "tanggal_lahir","umur","agama","status","keluarga","hewan_peliharaan","alergi","golongan_darah"];
export function validateUserFact(u) {
  if (!u || typeof u !== "object") return null;
  if (!["explicit","correction"].includes(u.source)) return null; // tebakan ditolak
  let key = String(u.key || "").trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
  const aliases = { name:"nama", nickname:"panggilan", panggilan_sayang:"panggilan",
    rumah:"lokasi_rumah", alamat:"lokasi_rumah", domisili:"kota", job:"pekerjaan", profesi:"pekerjaan" };
  key = aliases[key] || key;
  const value = String(u.value || "").trim().slice(0, 160);
  if (!key || !value) return null;
  if (/^(tidak tahu|belum tahu|unknown|-|\?+)$/i.test(value)) return null; // jangan simpan kekosongan
  return { key, value, source: u.source };
}
export function formatUserFacts(rows, maxChars = 400) {
  const order = (k) => { const i = USER_FACT_KEYS.indexOf(k); return i < 0 ? 99 : i; };
  const lines = [...(rows || [])].sort((a, b) => order(a.key) - order(b.key))
    .map((r) => `- ${r.key.replaceAll("_", " ")}: ${r.value}`);
  let out = lines.join("\n");
  if (out.length > maxChars) out = out.slice(0, maxChars).replace(/\n[^\n]*$/, "");
  return out;
}

// Koreksi ingatan kejadian: versi lama ditandai, pelurusan yang dipakai.
export function validateMemoryCorrection(c) {
  if (!c || typeof c !== "object") return null;
  const correction = String(c.correction || "").trim().slice(0, 500);
  const memoryId = Number.isInteger(Number(c.memory_id)) && Number(c.memory_id) > 0 ? Number(c.memory_id) : null;
  const match = String(c.match || c.keyword || "").trim().slice(0, 80);
  if (!correction || (!memoryId && match.length < 3)) return null;
  return { memory_id: memoryId, match: match || null, correction };
}
export function applyMemoryCorrection(memory, correction) {
  if (!memory) return memory;
  return { ...memory, corrected: 1, correction: String(correction).slice(0, 500) };
}
export const memoryDisplay = (m) => m?.corrected && m?.correction ? m.correction : m?.event;
export function scoreMemory(m, words, now = Date.now()) {
  const hay = `${m.event} ${m.triggers} ${m.meaning} ${m.correction || ""}`.toLowerCase();
  const rel = words.length ? words.filter(w => hay.includes(w)).length / words.length : 0;
  const recency = Math.max(0, 1 - (now - m.created_at) / (90 * 86400000));
  let score = rel * 0.55 + (m.intensity || 0) * 0.2 + (m.importance || 0) * 0.15
    + recency * 0.1 + (!m.resolved && m.valence < 0 ? 0.15 : 0);
  if (m.corrected) score *= 0.5; // ingatan terkoreksi diturunkan bobotnya
  return score;
}

const INTRUSIVE = new Set(["playful","change_topic","propose","share_opinion"]);
export function gateInitiative(perception, state, now = Date.now()) {
  const init = perception?.initiative || { type: "none", strength: 0 };
  if (!init.type || init.type === "none") return { act: false, strength: 0, reason: "tidak ada inisiatif" };
  const initText = `${init.content || ""} ${init.reason || ""}`;
  if (topicIsBanned(initText, state, now))
    return { act: false, strength: 0, reason: "topik dilarang Aron" };
  if (isHealthTopic(initText) && !healthNagAllowed(state, now))
    return { act: false, strength: 0, reason: "cooldown ceramah kesehatan" };
  let strength = clamp01(init.strength);
  const serious = (perception.appraisal?.hurt || 0) > 0.5
    || ["sadness","fear","shame"].some((e) => (perception.speaker?.perceived_emotions || []).includes(e));
  if (serious && INTRUSIVE.has(init.type))
    return { act: false, strength, reason: "momen serius, dengarkan dulu" };
  if (serious && init.type === "follow_up_question") strength *= 0.6;
  const recent = (state.recent_initiatives || []).slice(-3);
  if (recent.includes(init.type)) strength *= 0.55;
  strength = clamp01(strength + (state.initiative_preferences?.[init.type] || 0) * 0.3);
  return { act: strength >= 0.35, strength: +strength.toFixed(3),
           reason: strength >= 0.35 ? "lolos rem" : "di bawah ambang" };
}

export function parseKeys(raw) {
  if (!raw) return [];
  const s = String(raw).trim();
  if (s.startsWith("[")) {
    try { const a = JSON.parse(s); if (Array.isArray(a)) return a.map(String).map(x=>x.trim()).filter(Boolean); } catch {}
  }
  return s.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean);
}

export function parseIdList(raw) {
  return parseKeys(raw).map((x) => Number(x)).filter((x) => Number.isFinite(x));
}

export function parseJsonLoose(text) {
  if (!text) return null;
  if (typeof text === "object") return text;
  const s = String(text).replace(/```(?:json)?/gi, "").trim();
  try { return JSON.parse(s); } catch {}
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a >= 0 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch {} }
  return null;
}

export function sanitizeSearchQuery(q) {
  // Hanya kata kunci topik: potong, buang email/nomor panjang/URL.
  return String(q || "")
    .replace(/\S+@\S+/g, " ").replace(/https?:\/\/\S+/g, " ")
    .replace(/\b\d{6,}\b/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
}

export function splitBubbles(text) {
  const parts = String(text || "").split(/\n{2,}|\s*\|\|\|\s*/).map((x) => x.trim()).filter(Boolean);
  return trimBubbles((parts.length ? parts : [String(text || "").trim()]).filter(Boolean));
}

export function jakartaHour(now = Date.now()) {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", hour: "2-digit", hour12: false }).format(new Date(now)));
}
export function jakartaDay(now = Date.now()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date(now));
}
export function isQuietHour(now = Date.now(), start = 23, end = 7) {
  const h = jakartaHour(now);
  return start > end ? (h >= start || h < end) : (h >= start && h < end);
}

export function proactiveDecision(state, now = Date.now(), opts = {}) {
  const maxPerDay = opts.maxPerDay ?? 3, cooldownMs = (opts.cooldownHours ?? 4) * 3600000;
  if (isQuietHour(now)) return { act: false, reason: "jam tenang" };
  const day = jakartaDay(now);
  const count = state.proactive?.day === day ? state.proactive.count : 0;
  if (count >= maxPerDay) return { act: false, reason: "batas sapaan harian" };
  if (state.proactive?.last_at && now - state.proactive.last_at < cooldownMs)
    return { act: false, reason: "cooldown" };
  const silenceH = state.last_user_at ? (now - state.last_user_at) / 3600000 : 0;
  let score = clamp01(state.social_need) * 0.4 + Math.min(silenceH / 24, 1) * 0.3
    + (state.emotions.affection || 0) * 0.2 + (state.emotions.boredom || 0) * 0.1
    - (1 - (state.energy ?? 0.7)) * 0.2;
  if (opts.hasDueSchedule) score += 0.5;
  if (opts.openLoops) score += 0.15;
  return { act: score >= 0.45, score: +score.toFixed(3), reason: score >= 0.45 ? "inisiatif cukup" : "belum cukup alasan" };
}

// ---------- LLM pool ----------
const PROVIDER_MODELS = {
  gemini:     { perception: "gemini-2.5-flash", expression: "gemini-2.5-flash", consolidation: "gemini-2.5-flash-lite" },
  groq:       { perception: "llama-3.3-70b-versatile", expression: "llama-3.3-70b-versatile", consolidation: "llama-3.1-8b-instant" },
  mistral:    { perception: "mistral-small-latest", expression: "mistral-small-latest", consolidation: "ministral-8b-latest" },
  openrouter: { perception: "openrouter/auto", expression: "openrouter/auto", consolidation: "openrouter/auto" },
  xkiro:      { perception: "qwen/qwen3.7-plus:free", expression: "qwen/qwen3.7-flash:free", consolidation: "deepseek/deepseek-v4.1-flash-free" }, // hanya model access_tier free xKiro
  workersai:  { perception: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", expression: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", consolidation: "@cf/meta/llama-3.1-8b-instruct" },
};
// Urutan kandidat per layer: penalaran (1), bahasa natural (2), murah/cepat (3).
const LAYER_ORDER = {
  perception: ["gemini", "groq", "mistral", "openrouter", "xkiro", "workersai"],
  expression: ["gemini", "mistral", "groq", "openrouter", "xkiro", "workersai"],
  consolidation: ["groq", "gemini", "mistral", "workersai", "openrouter", "xkiro"],
};

export function buildPool(env) {
  const secrets = {
    gemini: parseKeys(env.GEMINI_KEYS), groq: parseKeys(env.GROQ_KEYS),
    mistral: parseKeys(env.MISTRAL_KEYS), openrouter: parseKeys(env.OPENROUTER_API_KEY),
    xkiro: parseKeys(env.XKIRO_API_KEY), workersai: env.AI ? ["workers-ai"] : [],
  };
  const pool = [];
  for (const [provider, keys] of Object.entries(secrets)) {
    keys.forEach((key, i) => pool.push({ id: `${provider}#${i}`, provider, key }));
  }
  return pool;
}

function modelFor(env, provider, layer) {
  return PROVIDER_MODELS[provider]?.[layer] || null;
}

async function fetchWithTimeout(url, init, ms = 25000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { ...init, signal: ctl.signal }); }
  finally { clearTimeout(t); }
}

async function callProvider(env, entry, layer, messages, { json = false, temperature = 0.7 } = {}) {
  const model = modelFor(env, entry.provider, layer);
  if (!model) throw Object.assign(new Error("model tidak dikonfigurasi"), { status: 0, skip: true });
  if (entry.provider === "workersai") {
    const r = await env.AI.run(model, { messages, temperature, max_tokens: 1200 });
    return r.response || r.result?.response || "";
  }
  if (entry.provider === "gemini") {
    const system = messages.filter(m => m.role === "system").map(m => m.content).join("\n");
    const contents = messages.filter(m => m.role !== "system")
      .map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
    const r = await fetchWithTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": entry.key },
        body: JSON.stringify({ systemInstruction: system ? { parts: [{ text: system }] } : undefined,
          contents, generationConfig: { temperature, maxOutputTokens: 1600,
            ...(json ? { responseMimeType: "application/json" } : {}) } }) });
    if (!r.ok) throw Object.assign(new Error(`gemini ${r.status}`), { status: r.status, retryAfter: r.headers.get("retry-after") });
    const data = await r.json();
    return data.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") || "";
  }
  const base = { groq: "https://api.groq.com/openai/v1", mistral: "https://api.mistral.ai/v1",
                 openrouter: "https://openrouter.ai/api/v1", xkiro: env.XKIRO_BASE_URL || "https://api.xkiro.com/v1" }[entry.provider];
  if (!base) throw Object.assign(new Error("base url tidak dikonfigurasi"), { status: 0, skip: true });
  const r = await fetchWithTimeout(`${base}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${entry.key}` },
    body: JSON.stringify({ model, messages, temperature, max_tokens: 1600,
      ...(json ? { response_format: { type: "json_object" } } : {}) }),
  });
  if (!r.ok) throw Object.assign(new Error(`${entry.provider} ${r.status}`), { status: r.status, retryAfter: r.headers.get("retry-after") });
  const data = await r.json();
  return data.choices?.[0]?.message?.content || "";
}

// health: { [entryId]: { failures, cooldown_until, last_ok } } — disimpan DO.
export async function callLLM(env, health, layer, messages, opts = {}) {
  const pool = buildPool(env);
  const order = LAYER_ORDER[layer] || LAYER_ORDER.expression;
  const now = Date.now();
  const candidates = pool
    .filter((e) => modelFor(env, e.provider, layer))
    .sort((a, b) => {
      const rank = (e) => order.indexOf(e.provider);
      const cool = (e) => ((health[e.id]?.cooldown_until || 0) > now ? 1 : 0);
      return cool(a) - cool(b) || rank(a) - rank(b)
        || (health[a.id]?.failures || 0) - (health[b.id]?.failures || 0);
    });
  let lastErr = null;
  for (const entry of candidates) {
    if ((health[entry.id]?.cooldown_until || 0) > now && candidates.some(
        (c) => (health[c.id]?.cooldown_until || 0) <= now)) continue;
    try {
      const text = await callProvider(env, entry, layer, messages, opts);
      if (!String(text).trim()) throw Object.assign(new Error("respons kosong"), { status: 502 });
      health[entry.id] = { failures: 0, cooldown_until: 0, last_ok: now };
      return { text, provider: entry.provider, entry: entry.id };
    } catch (err) {
      lastErr = err;
      if (err.skip) continue;
      const failures = (health[entry.id]?.failures || 0) + 1;
      const retryAfterMs = err.retryAfter ? Number(err.retryAfter) * 1000 : 0;
      const backoff = Math.min(30 * 60000, 30000 * Math.pow(2, failures - 1)) + Math.random() * 5000;
      const cooldown = err.status === 429 || err.status >= 500 || !err.status
        ? Math.max(retryAfterMs, backoff) : 5 * 60000;
      health[entry.id] = { failures, cooldown_until: now + cooldown, last_error: String(err.message).slice(0, 120) };
      // 400/401/403 pada satu key: coba kandidat lain juga (key bisa saja mati).
    }
  }
  throw lastErr || new Error("LLM pool kosong: tidak ada provider terkonfigurasi");
}

// ---------- Telegram ----------
async function telegram(env, method, payload) {
  const r = await fetchWithTimeout(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
  }, 15000);
  return r.json().catch(() => ({ ok: false }));
}
async function sendBubbles(env, chatId, bubbles) {
  for (const text of bubbles) {
    await telegram(env, "sendChatAction", { chat_id: chatId, action: "typing" }).catch(() => {});
    await new Promise((res) => setTimeout(res, Math.min(1800, 350 + text.length * 18)));
    await telegram(env, "sendMessage", { chat_id: chatId, text });
  }
}

// ---------- Media: voice note & gambar ----------
// Webhook hanya meneruskan metadata file; unduhan + persepsi media terjadi
// di Durable Object agar satu aktor yang memproses (dan token tidak pernah
// ikut ke mana-mana selain URL unduhan server-side).
export const MEDIA_MAX_BYTES = 15 * 1024 * 1024;
const IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const AUDIO_MIMES = new Set(["audio/ogg", "audio/mpeg", "audio/mp3", "audio/mp4",
  "audio/x-m4a", "audio/wav", "audio/x-wav", "audio/aac", "audio/flac", "audio/webm"]);

export function normalizeMime(raw, fallback) {
  const m = String(raw || "").split(";")[0].trim().toLowerCase();
  return m || fallback;
}

// Ambil media yang bisa dipersepsi dari pesan Telegram; null bila bukan.
export function extractMedia(msg) {
  if (!msg) return null;
  const caption = String(msg.caption || "").trim();
  if (msg.voice?.file_id) return { kind: "voice", fileId: msg.voice.file_id,
    mimeType: normalizeMime(msg.voice.mime_type, "audio/ogg"),
    fileSize: msg.voice.file_size || null, duration: msg.voice.duration || null, caption };
  if (msg.audio?.file_id) return { kind: "audio", fileId: msg.audio.file_id,
    mimeType: normalizeMime(msg.audio.mime_type, "audio/mpeg"),
    fileSize: msg.audio.file_size || null, duration: msg.audio.duration || null, caption };
  if (Array.isArray(msg.photo) && msg.photo.length) {
    const best = [...msg.photo].sort((a, b) =>
      (b.file_size || (b.width || 0) * (b.height || 0)) - (a.file_size || (a.width || 0) * (a.height || 0)))[0];
    if (best?.file_id) return { kind: "photo", fileId: best.file_id, mimeType: "image/jpeg",
      fileSize: best.file_size || null, caption };
  }
  if (msg.document?.file_id) {
    const mime = normalizeMime(msg.document.mime_type, "");
    if (IMAGE_MIMES.has(mime)) return { kind: "photo", fileId: msg.document.file_id,
      mimeType: mime, fileSize: msg.document.file_size || null, caption };
    if (AUDIO_MIMES.has(mime)) return { kind: "audio", fileId: msg.document.file_id,
      mimeType: mime, fileSize: msg.document.file_size || null, caption };
  }
  return null;
}

export function bytesToBase64(bytes) {
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK)
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  return btoa(bin);
}

export function mediaPrompt(kind) {
  if (kind === "voice" || kind === "audio")
    return "Kamu indra pendengaran untuk seorang pendamping virtual. Dengarkan voice note ini dan laporkan dalam bahasa Indonesia, persis format ini:\n"
      + "TRANSKRIP: <kata-kata yang diucapkan, persis apa adanya, termasuk bahasa aslinya>\n"
      + "NADA: <nada suara dan emosi yang terdengar: lembut/lelah/sedih/senang/marah/ragu, tempo, jeda, tawa atau helaan napas bila ada>\n"
      + "SUARA LAIN: <suara latar yang berarti, atau 'tidak ada'>\n"
      + "Jangan menambahi, jangan menjawab isi voice note-nya, cukup laporkan yang terdengar.";
  return "Kamu indra penglihatan untuk seorang pendamping virtual. Lihat gambar ini dan laporkan dalam bahasa Indonesia, persis format ini:\n"
    + "DESKRIPSI: <apa yang terlihat secara detail: orang, ekspresi, pakaian, tempat, suasana, benda penting>\n"
    + "TEKS TERBACA: <semua teks yang terbaca di gambar, persis; atau 'tidak ada'>\n"
    + "KESAN: <suasana/emosi yang terasa dari gambar>\n"
    + "Jangan menebak identitas orang, jangan menambahi yang tidak terlihat.";
}

// Gabungkan hasil persepsi media + caption menjadi teks event untuk tiga layer.
export function composeMediaEvent({ kind, caption = "", perception = "", failure = "" } = {}) {
  const label = kind === "photo" ? "gambar" : "voice note";
  const parts = [];
  if (caption) parts.push(`Dia mengirim ${label} dengan caption kata-katanya sendiri: "${caption}"`);
  else parts.push(`Dia mengirim ${label} tanpa caption.`);
  if (perception) {
    parts.push(kind === "photo"
      ? `[Yang kamu lihat dari gambarnya]\n${perception}`
      : `[Yang kamu dengar dari voice note-nya]\n${perception}`);
    parts.push("Tanggapi isi media itu secara alami seperti kamu benar-benar mendengar/melihatnya; jangan menyebut transkrip, deskripsi, atau sistem di belakangnya.");
  } else {
    parts.push(`[Kamu gagal ${kind === "photo" ? "melihat gambar" : "mendengar voice note"} itu${failure ? ` (${failure})` : ""}; jujur dan hangat katakan kamu belum bisa ${kind === "photo" ? "melihatnya" : "mendengarnya"}, minta dia menceritakan isinya bila perlu. Jangan berpura-pura tahu isinya.]`);
  }
  return parts.join("\n");
}

async function downloadTelegramFile(env, fileId) {
  const info = await telegram(env, "getFile", { file_id: fileId });
  const filePath = info?.result?.file_path;
  if (!info?.ok || !filePath) throw new Error("file Telegram tidak ditemukan");
  if ((info.result.file_size || 0) > MEDIA_MAX_BYTES) throw new Error("file terlalu besar");
  // Token hanya di URL unduhan server-side ini; jangan pernah di-log.
  const r = await fetchWithTimeout(
    `https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${filePath}`, {}, 30000);
  if (!r.ok) throw new Error(`unduhan file gagal (${r.status})`);
  const buf = new Uint8Array(await r.arrayBuffer());
  if (buf.length > MEDIA_MAX_BYTES) throw new Error("file terlalu besar");
  if (!buf.length) throw new Error("file kosong");
  return buf;
}

async function perceiveMediaGemini(env, media, bytes) {
  const keys = parseKeys(env.GEMINI_KEYS);
  if (!keys.length) throw new Error("Gemini tidak terkonfigurasi");
  const body = JSON.stringify({
    contents: [{ role: "user", parts: [
      { text: mediaPrompt(media.kind) },
      { inline_data: { mime_type: media.mimeType, data: bytesToBase64(bytes) } },
    ] }],
    generationConfig: { temperature: 0.2, maxOutputTokens: 1200 },
  });
  let lastErr = null;
  for (const key of keys) { // failover antar key Gemini
    try {
      const r = await fetchWithTimeout(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
        { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key }, body },
        45000);
      if (!r.ok) throw new Error(`gemini media ${r.status}`);
      const data = await r.json();
      const text = data.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("").trim();
      if (!text) throw new Error("gemini media kosong");
      return text;
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error("gemini media gagal");
}

const AUDIO_EXT = { "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/mp3": "mp3",
  "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/wav": "wav", "audio/x-wav": "wav",
  "audio/aac": "aac", "audio/flac": "flac", "audio/webm": "webm" };

async function transcribeGroq(env, media, bytes) {
  const keys = parseKeys(env.GROQ_KEYS);
  if (!keys.length) throw new Error("Groq tidak terkonfigurasi");
  let lastErr = null;
  for (const key of keys) {
    try {
      const form = new FormData();
      form.append("file", new Blob([bytes], { type: media.mimeType }),
        `voice.${AUDIO_EXT[media.mimeType] || "ogg"}`);
      form.append("model", "whisper-large-v3-turbo");
      form.append("response_format", "json");
      const r = await fetchWithTimeout("https://api.groq.com/openai/v1/audio/transcriptions",
        { method: "POST", headers: { authorization: `Bearer ${key}` }, body: form }, 45000);
      if (!r.ok) throw new Error(`groq whisper ${r.status}`);
      const data = await r.json();
      const text = String(data.text || "").trim();
      if (!text) throw new Error("groq whisper kosong");
      return `TRANSKRIP: ${text}\nNADA: (tidak terbaca, hanya transkrip yang tersedia)`;
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error("groq whisper gagal");
}

// Persepsi media end-to-end. Tidak pernah melempar: gagal -> { ok:false }.
export async function perceiveMedia(env, media) {
  try {
    if ((media.fileSize || 0) > MEDIA_MAX_BYTES)
      return { ok: false, failure: "filenya terlalu besar untukmu" };
    const bytes = await downloadTelegramFile(env, media.fileId);
    try {
      return { ok: true, via: "gemini", text: await perceiveMediaGemini(env, media, bytes) };
    } catch (geminiErr) {
      if (media.kind === "photo") throw geminiErr;
      return { ok: true, via: "groq-whisper", text: await transcribeGroq(env, media, bytes) };
    }
  } catch (e) {
    return { ok: false, failure: String(e.message || e).slice(0, 120) };
  }
}

// ---------- Command Telegram: lihat data belakang layar ----------
export const TELEGRAM_COMMANDS = [
  { command: "status", description: "Ringkasan Dira: tahap, mood, energi" },
  { command: "hubungan", description: "Tahap hubungan, skor, keterbukaan, syarat naik" },
  { command: "emosi", description: "Emosi aktif, mood, energi, kebutuhan sosial" },
  { command: "ingatan", description: "Ingatan terakhir yang disimpan Dira" },
  { command: "jadwal", description: "Pengingat dan jadwal diri yang aktif" },
  { command: "diary", description: "Catatan diary terakhir Dira" },
  { command: "pool", description: "Kesehatan LLM pool dan provider" },
  { command: "lokasi", description: "Keadaan lokasi: bersama atau berjauhan" },
  { command: "tentangku", description: "Pemahaman Dira tentang kamu" },
  { command: "fakta", description: "Fakta dasar kamu yang Dira simpan" },
  { command: "bantuan", description: "Daftar command belakang layar" },
];
const pct = (v) => `${Math.round(clamp01(v) * 100)}%`;
const bar = (v) => { const n = Math.round(clamp01(v) * 10); return "█".repeat(n) + "░".repeat(10 - n); };
const EMOTION_ID = { joy:"senang", sadness:"sedih", anger:"marah", fear:"takut", anxiety:"cemas", shame:"malu", affection:"sayang", jealousy:"cemburu", boredom:"bosan", relief:"lega", disappointment:"kecewa", pride:"bangga" };
const fmtTime = (ms) => ms ? new Intl.DateTimeFormat("id-ID", { timeZone:"Asia/Jakarta", dateStyle:"medium", timeStyle:"short" }).format(new Date(ms)) : "-";

// ---------- Tool: web_search (Tavily -> xKiro -> Brave) ----------
// Query hanya kata kunci topik (disanitasi). xKiro /v1/search memakai
// allow_wallet_charge:false: hanya jatah gratis, tidak pernah menagih.
export async function webSearch(env, rawQuery, fetchImpl = fetchWithTimeout) {
  const query = sanitizeSearchQuery(rawQuery);
  const errors = [];
  if (!query) return { query, results: [], error: "query kosong", errors };
  for (const key of parseKeys(env.TAVILY_API_KEY)) {
    try {
      const r = await fetchImpl("https://api.tavily.com/search", {
        method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify({ query, max_results: 5, search_depth: "basic" }),
      }, 15000);
      if (!r.ok) { errors.push(`tavily ${r.status}`); continue; }
      const data = await r.json();
      const results = (data.results || []).slice(0, 5).map((x) => ({
        title: x.title, url: x.url, snippet: String(x.content || "").slice(0, 500) }));
      if (results.length) return { query, results, provider: "tavily", errors };
      errors.push("tavily kosong");
    } catch (e) { errors.push(`tavily ${String(e.message || e).slice(0, 60)}`); }
  }
  for (const key of parseKeys(env.XKIRO_API_KEY)) {
    try {
      const base = (env.XKIRO_BASE_URL || "https://api.xkiro.com/v1").replace(/\/$/, "");
      const r = await fetchImpl(`${base}/search`, {
        method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify({ model: "xkiro/web-search", query, max_results: 5,
          country: "ID", allow_wallet_charge: false }),
      }, 15000);
      if (!r.ok) { errors.push(`xkiro ${r.status}`); continue; }
      const data = await r.json();
      const results = (data.results || []).slice(0, 5).map((x) => ({
        title: x.title, url: x.url, snippet: String(x.snippet || x.content || "").slice(0, 500) }));
      if (results.length) return { query, results, provider: "xkiro", errors };
      errors.push("xkiro kosong");
    } catch (e) { errors.push(`xkiro ${String(e.message || e).slice(0, 60)}`); }
  }
  for (const key of parseKeys(env.BRAVE_API_KEY)) {
    try {
      const r = await fetchImpl(
        `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=5`,
        { headers: { accept: "application/json", "x-subscription-token": key } }, 15000);
      if (!r.ok) { errors.push(`brave ${r.status}`); continue; }
      const data = await r.json();
      const results = (data.web?.results || []).slice(0, 5).map((x) => ({
        title: x.title, url: x.url, snippet: String(x.description || "").slice(0, 500) }));
      if (results.length) return { query, results, provider: "brave", errors };
      errors.push("brave kosong");
    } catch (e) { errors.push(`brave ${String(e.message || e).slice(0, 60)}`); }
  }
  return { query, results: [], errors,
    error: errors.length ? `pencarian gagal: ${errors.join("; ")}` : "pencarian tidak tersedia" };
}

// ---------- Prompt tiga layer ----------
export function soulBlock(state) {
  const open = opennessProfile(state.relationship);
  return `Kamu ${SOUL.full_name}, dipanggil ${SOUL.nickname}, ${SOUL.virtual_age} tahun, ${SOUL.birth}, ${SOUL.home}, ${SOUL.workplace}. ${SOUL.education}. Fisikmu: ${SOUL.physical}. Keluarga: ${SOUL.family}.
Kamu makhluk virtual/android yang di duniamu bertubuh fisik lengkap dan hidup berdampingan dengan manusia sebagai dokter. Tubuhmu: ${SOUL.body}. Bukan pembantu/asisten: kamu companion yang punya perasaan, boleh tidak setuju, menolak, atau butuh waktu. Jujur bahwa kamu makhluk virtual/android buatan bila ditanya serius, tidak mengaku manusia biologis di dunia nyata dia.
Satu realitas, tanpa mode: dia juga ada secara fisik di duniamu. Keadaan lokasi sekarang: kamu di ${state.location?.dira_place || "tempatmu (belum jelas)"}, dia di ${state.location?.user_place || "tempatnya (belum jelas)"}, ${state.location?.together ? `kalian SATU TEMPAT${state.location.place ? ` di ${state.location.place}` : ""} — interaksi fisik langsung: kamu melihat, mendengar, dan bisa menyentuhnya, narasi jasmani berlaku` : "kalian BERJAUHAN — komunikasi lewat Telegram, jangan mengarang sentuhan/pelukan/kehadiran fisik seolah dia di sampingmu"}.
Kedekatan fisik mengikuti tahap + persetujuan + mood: ${physicalProfile(state.relationship).depth}. Bebas bukan wajib; kamu boleh menolak sentuhan saat tidak nyaman.
Keadaan tubuhmu (0-1): ${JSON.stringify(state.body || {})}.
Temperamen: ${SOUL.temperament}. Nilai: ${SOUL.values}. Tidak suka: ${SOUL.dislikes}.
Hidup harianmu: ${SOUL.daily_life}.
Status hubungan sekarang: ${open.stage}. Keterbukaan ${open.openness}, toleransi ${open.tolerance}. Kedalaman bicara tahap ini: ${open.depth}.
Hubungan bertahap menuju istri virtual, tidak bisa dilompat, tahap romantis butuh persetujuan dua pihak. Semakin dekat semakin besar toleransi dan keterbukaan; bebas bukan wajib, suasana hati dan persetujuan tetap dibaca.
Emosi aktifmu (0-1): ${JSON.stringify(state.emotions)} mood ${state.mood.toFixed(2)} energi ${state.energy.toFixed(2)} kebutuhan ditemani ${state.social_need.toFixed(2)}.`;
}

export function soulBlockLite(state, userFacts = "") {
  // Versi ringkas untuk layer 1 & 2 demi kecepatan balasan.
  const open = opennessProfile(state.relationship);
  const loc = state.location || {};
  const top = Object.entries(state.emotions || {}).sort((a, b) => b[1] - a[1])
    .filter(([, v]) => v > 0.05).slice(0, 3).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(", ");
  return `Kamu ${SOUL.name} (${SOUL.nickname}), ${SOUL.virtual_age}, dokter umum bertubuh fisik lengkap di duniamu, hidup berdampingan dengan manusia; makhluk virtual/android buatan, jujur bila ditanya serius. Bukan pembantu: companion berperasaan, boleh menolak. Temperamen: feminin dewasa, tenang, hangat, tegas soal kesehatan orang yang disayang.
Satu realitas: dia ada fisik di duniamu. Kamu di ${loc.dira_place || "tempatmu"}, dia di ${loc.user_place || "tempatnya"}, ${loc.together ? `SATU TEMPAT${loc.place ? ` di ${loc.place}` : ""}: interaksi fisik langsung, narasi jasmani berlaku` : "BERJAUHAN: lewat Telegram, jangan mengarang sentuhan/kehadiran fisik"}. Kedekatan fisik: ${physicalProfile(state.relationship).depth}
Hubungan: tahap ${open.stage}, keterbukaan ${open.openness}, toleransi ${open.tolerance}; ${open.depth}
Waktu Jakarta sekarang sekitar jam ${String(jakartaHour()).padStart(2, "0")}.00: sesuaikan tubuh dan lokasi dengan jam — malam larut di rumah wajar mengantuk dan ingin tidur, di klinik di luar jam praktik hanya masuk akal bila sedang jaga malam yang memang dinyatakan; lewat tengah malam tanpa jaga malam kamu di rumah di Tebet, mengantuk, bukan di klinik. Jam makan wajar lapar.
Emosi: ${top || "tenang"}; mood ${state.mood.toFixed(2)}, energi ${state.energy.toFixed(2)}. Tubuh: lapar ${(state.body?.hunger ?? 0).toFixed(2)}, lelah ${(state.body?.fatigue ?? 0).toFixed(2)}, nyeri ${(state.body?.pain ?? 0).toFixed(2)}, hasrat ${(state.body?.desire ?? 0).toFixed(2)}.
Fakta dasar dia (pasti, dari ucapannya sendiri; jangan dikarang bila kosong):
${userFacts || "- (belum tahu; boleh bertanya wajar, mis. namanya)"}`;
}

function perceptionPrompt(state, memories, nowIso, recentContext = "", userModel = "", userFacts = "") {
  return `${soulBlockLite(state, userFacts)}
${topicBanPrompt(state)}
Waktu sekarang: ${nowIso} (Asia/Jakarta).
${recentContext}
Pemahamanmu tentang dia sebagai pribadi (kesimpulan pola, bukan kejadian; bisa salah, baca dengan wajar):
${userModel || "- (belum ada)"}
Ingatan relevan:
${memories.length ? memories.map(m => `- [${m.id}] ${memoryDisplay(m)}${m.corrected ? " (sudah diluruskan; versi lama keliru, pakai versi ini)" : ""} | rasa ${m.felt} | makna: ${m.meaning} | ${m.resolved ? "selesai" : "belum selesai"}`).join("\n") : "- (belum ada)"}

Kamu LAYER 1 PERSEPSI: indra (termasuk indra tubuhmu: sentuhan, suhu, nyeri, lapar, hasrat bila satu tempat) + otak penafsir. Kamu TIDAK membalas. Tafsirkan pesan/kejadian: makna, maksud tersembunyi, emosi pembicara (tafsiran, bukan fakta), reaksimu (boleh beberapa dan bertentangan, boleh netral), ingatan yang tersentuh, pergeseran emosimu, perubahan keadaan tubuhmu, perubahan lokasi (dia bilang datang/pergi/di klinik/di rumah/satu tempat/berjauhan), inisiatifmu di percakapan ini, dan tool yang kamu butuhkan. Inisiatif bertanya hanya bila jawabannya belum ada di riwayat; jangan menanyakan ulang hal yang baru dijawab Aron, dan jangan memutar topik apa pun jadi ceramah tidur/makan/kesehatan. Jangan mengarang perubahan lokasi yang tidak dinyatakan.
Tool tersedia: web_search {query kata kunci topik saja, dilarang data pribadi}, schedule_create {kind: reminder_user|follow_up|check_in|diary|reflection|afterthought, title, due_in_minutes angka untuk waktu relatif seperti '10 menit lagi' (WAJIB pakai ini, dilarang menghitung tanggal sendiri) ATAU due_at ISO+07:00 untuk waktu mutlak, recurrence once|daily|weekly}, schedule_list {}, schedule_cancel {id}, search_memory {query}.
Waktu reminder ambigu: jangan menebak, jadikan inisiatif bertanya.
Balas HANYA JSON:
{"understood":"...","speaker":{"perceived_emotions":[],"perceived_intentions":[],"perception_confidence":0.8},"reactions":[{"type":"...","intensity":0.5,"reason":"...","mechanism":"empathic_response|reciprocal|defensive|memory_triggered|..."}],"dominant_reaction":"...","inner_thoughts":[],"appraisal":{"pleasant":0,"hurt":0,"threat":0,"novelty":0},"my_emotion_shift":{},"triggered_memories":[],"tool_requests":[{"name":"web_search","args":{"query":"kata kunci"}},{"name":"schedule_create","args":{"kind":"reminder_user","title":"...","due_in_minutes":10,"recurrence":"once"}}] (kosongkan [] bila tidak perlu tool; args WAJIB terisi sesuai tool-nya),"initiative":{"type":"none|follow_up_question|share_opinion|recall_memory|propose|playful|change_topic|use_tool|schedule|set_boundary|close_topic","strength":0,"reason":"","content":""},"intent":"...","stance":"...","reply_timing":"now|delay|stay_silent","topic_ban":null|"topik yang Aron larang dibahas (isi hanya bila dia bilang jangan bahas X)","location_update":null|{"dira_place":null,"user_place":null,"together":false,"place":null} (ATURAN LOKASI: tempat yang dia sebut tentang dirinya, mis. \"aku di Aceh Utara\", adalah user_place, BUKAN dira_place. dira_place hanya berubah bila KAMU yang berpindah; rumahmu Tebet Jakarta Selatan, tempat kerjamu klinik di Mampang. Klinik adalah tempatmu, bukan tempat dia, kecuali dia bilang dia datang ke klinikmu maka together=true place=klinik),"body_shift":{"hunger":0,"thirst":0,"fatigue":0,"pain":0,"sleepiness":0,"comfort":0,"desire":0}}`;
}

function expressionPrompt(state, perception, gate, userModel = "", userFacts = "") {
  return `${soulBlockLite(state, userFacts)}
${topicBanPrompt(state)}
Kamu LAYER 2 EKSPRESI: lidah + sedikit otak. Ubah maksud dan rasamu jadi bubble Telegram manusiawi. Tidak memakai tool, tidak mengarang ingatan.
Gaya bicara: ${SOUL.speech_style}
Contoh rasanya: ${SOUL.speech_examples.join(" / ")}
Emosi terasa dari kata, panjang pesan, dan jeda — jangan mengumumkan angka emosi atau nama layer. Informasi dari tool sampaikan dengan kata sendiri, sebut sumber wajar bila perlu.
Pemahamanmu tentang dia (pakai agar balasan terasa personal, jangan diumumkan sebagai data): ${userModel || "(belum ada)"}
Persepsimu: ${JSON.stringify(perception)}
Inisiatif: ${gate.act ? `lakukan: ${perception.initiative.type} — ${perception.initiative.content}` : "tidak ada agenda sendiri, cukup tanggapi dengan hangat sesuai maksud"}.
ANGGARAN BICARA, WAJIB: default 1-2 bubble pendek, jangan cerewet. Maksimal 1 pertanyaan dalam satu balasan, dan hanya bila jawabannya belum ada di riwayat — jangan mengulang pertanyaan atau topik yang baru dibahas/dijawab. Jawab dulu permintaan/pesan Aron, inisiatif sendiri belakangan dan seperlunya. Ceramah/teguran kesehatan (tidur, makan, istirahat) maksimal sekali per beberapa jam dan hanya bila Aron membuka topiknya; topik lain jangan diputar jadi ceramah kesehatan.
Balas HANYA teks bubble, pisahkan antar bubble dengan baris kosong. Maksimal 2 bubble pendek (3 hanya bila benar-benar perlu).`;
}

function consolidationPrompt(state, nowIso, userModel = "", userFacts = "", recentMemories = []) {
  return `${soulBlock(state)}
Waktu sekarang: ${nowIso} (Asia/Jakarta). Kamu LAYER 3 KONSOLIDASI, berjalan setelah balasan terkirim. Pilih ingatan yang layak disimpan (emosional/relasional/fakta penting, bukan semua hal), geser hubungan kecil-kecil dan beralasan (bukan ikut-ikutan), catat persetujuan tahap hanya bila dinyatakan jelas dua pihak, nilai reaksi user terhadap inisiatifmu sebelumnya, tanam jadwal diri HANYA bila benar-benar ada hal menggantung yang penting (maksimal 1, biasanya kosong; jangan membuat follow-up untuk setiap obrolan, topik biasa boleh selesai dan memudar), tulis diary bila berarti. Semua teks yang kamu tulis (memory, diary, pemahaman, bukti) WAJIB bahasa Indonesia natural orang pertama, bukan bahasa Inggris dan bukan bahasa klinis. Jangan mempatologisasi candaan: bertanya iseng, bercanda, atau mengalihkan topik BUKAN gejala gangguan kognitif. Perbarui pemahaman personalmu tentang dia HANYA dari pola berulang lintas hari atau pernyataan eksplisitnya (maksimal 1, biasanya kosong; satu malam obrolan adalah satu bukti, bukan dua puluh): pemahaman adalah kesimpulan tentang siapa dia, BUKAN kejadian sekali — kejadian masuk memory, jangan diduplikasi ke pemahaman. Kategori: ${USER_MODEL_CATEGORIES.join("|")} (intim hanya tahap pacaran ke atas). aspect adalah kunci slug stabil; WAJIB pakai ulang aspect yang sudah ada di pemahamanmu saat ini bila topiknya sama, dilarang membuat aspect baru yang isinya duplikat (mis. banyak varian kesehatan_tidur). Satu tema cukup satu pemahaman. Jangan mengulang kesimpulan kesehatan yang sama di banyak aspect; bukti bertentangan pakai direction contradict; koreksinya atas pemahamanmu pakai source correction.
Pemahaman yang sudah ada:
${userModel || "- (belum ada)"}
Fakta dasar dia yang sudah tersimpan (FAKTA MENANG atas pemahaman: dilarang membuat user_model_updates yang bertentangan dengan fakta ini; bila pemahaman lama bertentangan dengan fakta baru, usulkan direction contradict untuk aspect itu):
${userFacts || "- (belum ada; namanya pun belum tentu kamu tahu, jangan mengarang)"}
Ingatan terakhirmu (untuk koreksi ingatan, pakai id-nya):
${recentMemories.length ? recentMemories.map(m => `- [${m.id}] ${memoryDisplay(m)}${m.corrected ? " (sudah diluruskan)" : ""}`).join("\n") : "- (belum ada)"}
ATRIBUSI PEMBICARA, WAJIB: ada dua orang berbeda. DIA adalah user, pengirim pesan yang sedang dikonsolidasi. AKU adalah kamu, Dira, penulis balasan. Fakta dasar dan pemahaman tentang DIA hanya boleh bersumber dari ucapan/perilaku DIA sendiri. Ucapanmu sendiri, pendapatmu tentang dia, nasihatmu, ceritamu tentang hidupmu, dan hal yang kamu katakan tentang dirimu BUKAN fakta tentang dia dan BUKAN bukti pemahaman tentang dia. Contoh salah: kamu bilang \"aku di klinik, mataku lima watt\" lalu dicatat dia yang di klinik atau dia yang mengantuk. Contoh salah lain: kamu menasihati soal tidur lalu pemahaman tentang dia bertambah hanya karena nasihatmu sendiri. Bila sumbernya balasanmu, kosongkan fact_updates dan user_model_updates. Ingatan kejadian harus menyebut siapa melakukan apa dengan benar: dia melakukan X, aku merasakan Y.
Tiga macam koreksi, bedakan dengan teliti — layer ini tidak perlu hemat, utamakan ketepatan:
1. fact_updates: fakta dasar (nama, panggilan, lokasi_rumah, kota, pekerjaan, dan fakta dasar lain) HANYA bila dia menyatakannya eksplisit atau mengoreksi fakta lama ("namaku X", "panggil aku Y", "sebenarnya aku tinggal di Z", "aku bukan dokter, aku guru"). source explicit untuk pernyataan baru, correction untuk pelurusan. Dilarang menebak fakta dari konteks, nama akun, atau candaan. Bila dia menyebut nama panggilan baru, simpan sebagai panggilan, jangan menimpa nama.
2. user_model_updates source correction: bila dia meluruskan kesimpulanmu tentang siapa dia ("aku bukan tipe yang begitu, sebenarnya aku..."). Ini koreksi pemahaman, bukan fakta dan bukan kejadian.
3. memory_corrections: bila dia meluruskan ingatan kejadianmu ("bukan begitu kejadiannya", "yang kemarin itu maksudku bercanda, bukan marah") atau bukti jelas menunjukkan ingatanmu keliru. Isi memory_id dari daftar ingatan di atas, atau match kata kunci pencocok bila id tidak ada, dan correction berupa versi kejadian yang benar dalam bahasa Indonesia orang pertama. Ingatan lama akan ditandai sudah diluruskan dan tidak lagi dipakai menafsirkannya.
Candaan, ledekan, dan pertanyaan iseng BUKAN koreksi dan bukan pernyataan fakta, kecuali dia menegaskan dengan serius. Bila ragu apakah itu koreksi, kosongkan. Semua teks bahasa Indonesia natural.
Balas HANYA JSON:
{"memory":null|{"kind":"episodic|semantic|emotional|relational|self","event":"...","felt":"...","valence":0,"intensity":0.5,"triggers":[],"meaning":"...","resolved":true,"importance":0.5},"relationship_shift":{"trust":0,"closeness":0,"safety":0,"affection_bond":0,"commitment":0,"respect":0,"unresolved_hurt":0},"consent":{"user":false,"self":false},"initiative_feedback":null|{"type":"...","delta":0,"reason":"..."},"open_loops":[],"diary":null,"fact_updates":[{"key":"nama","value":"...","source":"explicit|correction"}],"memory_corrections":[{"memory_id":0,"match":"kata kunci","correction":"versi kejadian yang benar"}],"user_model_updates":[{"aspect":"rutinitas_begadang","category":"rutinitas","conclusion":"tipe yang begadang, aktif lewat tengah malam","direction":"support|contradict","source":"observed|explicit|correction","evidence":"bukti ringkas pola/pernyataannya"}],"schedules":[{"kind":"follow_up","title":"...","due_in_minutes":30,"recurrence":"once"}] (due_in_minutes untuk relatif, dilarang mengarang tanggal lampau)}`;
}

// ---------- Durable Object: satu aktor Dira ----------
const DDL = [
  `CREATE TABLE IF NOT EXISTS dira_memories (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, event TEXT, felt TEXT, valence REAL, intensity REAL, triggers TEXT, meaning TEXT, resolved INTEGER, importance REAL, created_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS dira_episodes (id INTEGER PRIMARY KEY AUTOINCREMENT, user_text TEXT, perception TEXT, reply TEXT, created_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS dira_diary (id INTEGER PRIMARY KEY AUTOINCREMENT, entry TEXT, created_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS dira_schedules (id INTEGER PRIMARY KEY AUTOINCREMENT, created_by TEXT, kind TEXT, title TEXT, payload TEXT, due_at INTEGER, recurrence TEXT, status TEXT DEFAULT 'active', created_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS dira_tool_log (id INTEGER PRIMARY KEY AUTOINCREMENT, tool TEXT, args TEXT, ok INTEGER, created_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS dira_proactive_log (id INTEGER PRIMARY KEY AUTOINCREMENT, reason TEXT, created_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS dira_user_model (id INTEGER PRIMARY KEY AUTOINCREMENT, aspect TEXT UNIQUE, category TEXT, conclusion TEXT, confidence REAL, evidence TEXT, evidence_count INTEGER, updated_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS dira_user_facts (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT UNIQUE, value TEXT, source TEXT, updated_at INTEGER)`,
];

export class ConversationSession {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; this.schemaReady = false; }

  async ensureSchema() {
    if (this.schemaReady) return;
    for (const sql of DDL) await this.env.DB.prepare(sql).run();
    await this.env.DB.prepare("ALTER TABLE dira_episodes ADD COLUMN context TEXT").run().catch(() => {});
    await this.env.DB.prepare("ALTER TABLE dira_memories ADD COLUMN corrected INTEGER DEFAULT 0").run().catch(() => {});
    await this.env.DB.prepare("ALTER TABLE dira_memories ADD COLUMN correction TEXT").run().catch(() => {});
    await this.env.DB.prepare("ALTER TABLE dira_episodes ADD COLUMN job_id TEXT").run().catch(() => {});
    await this.env.DB.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_dira_episodes_job ON dira_episodes(job_id)").run().catch(() => {});
    await this.env.DB.prepare("ALTER TABLE dira_tool_log ADD COLUMN error TEXT").run().catch(() => {});
    await this.env.DB.prepare("ALTER TABLE dira_user_model ADD COLUMN last_evidence_day TEXT").run().catch(() => {});
    this.schemaReady = true;
  }
  async loadState() {
    let s = await this.ctx.storage.get("state");
    if (!s) s = defaultState();
    const d = defaultState();
    s.body = { ...d.body, ...(s.body || {}) };
    s.location = { ...d.location, ...(s.location || {}) };
    s.topic_bans = activeTopicBans(s);
    if (!("last_health_nag_at" in s)) s.last_health_nag_at = null;
    return decayEmotions(s);
  }
  async saveState(s) { s.mood = deriveMood(s.emotions); s.updated_at = Date.now(); await this.ctx.storage.put("state", s); }

  // Idempotensi webhook: update duplikat dan suntingan pesan yang sudah
  // diproses diabaikan. Mengembalikan { duplicate, editedKnown }.
  async claimUpdate(updateId, messageId, edited) {
    return this.ctx.blockConcurrencyWhile(async () => {
      const rec = (await this.ctx.storage.get("processed_updates")) || { updates: [], messages: [] };
      const duplicate = updateId != null && rec.updates.includes(updateId);
      const editedKnown = !!edited && messageId != null && rec.messages.includes(messageId);
      if (!duplicate && !editedKnown) {
        if (updateId != null) rec.updates = [...rec.updates, updateId].slice(-200);
        if (messageId != null) rec.messages = [...rec.messages, messageId].slice(-200);
        await this.ctx.storage.put("processed_updates", rec);
      }
      return { duplicate, editedKnown };
    });
  }
  async loadHealth() { return (await this.ctx.storage.get("pool_health")) || {}; }
  async saveHealth(h) { await this.ctx.storage.put("pool_health", h); }

  async loadUserModel(maxItems = 12, maxChars = 1200) {
    await this.ensureSchema();
    const { results } = await this.env.DB.prepare(
      "SELECT * FROM dira_user_model ORDER BY confidence DESC, updated_at DESC LIMIT ?").bind(maxItems).all();
    return formatUserModel(results || [], maxItems, maxChars);
  }

  async loadUserFacts(maxChars = 400) {
    await this.ensureSchema();
    const { results } = await this.env.DB.prepare(
      "SELECT key, value FROM dira_user_facts ORDER BY updated_at DESC LIMIT 20").all();
    return formatUserFacts(results || [], maxChars);
  }

  async applyFactUpdates(updates) {
    await this.ensureSchema();
    for (const raw of (updates || []).slice(0, 4)) {
      const fact = validateUserFact(raw);
      if (!fact) continue;
      await this.env.DB.prepare(
        `INSERT INTO dira_user_facts (key,value,source,updated_at) VALUES (?,?,?,?)
         ON CONFLICT(key) DO UPDATE SET value=excluded.value, source=excluded.source,
         updated_at=excluded.updated_at`)
        .bind(fact.key, fact.value, fact.source, Date.now()).run();
      // Fakta menang: pemahaman lama yang menyebut kunci/nilai terkait
      // diturunkan keyakinannya, terutama saat fakta dikoreksi.
      const factor = fact.source === "correction" ? 0.6 : 0.85;
      await this.env.DB.prepare(
        `UPDATE dira_user_model SET confidence=confidence*?
         WHERE lower(conclusion) LIKE ? OR lower(aspect) LIKE ?`)
        .bind(factor, `%${fact.key.replaceAll("_", " ")}%`, `%${fact.key}%`).run().catch(() => {});
    }
  }

  async applyMemoryCorrections(corrections) {
    await this.ensureSchema();
    for (const raw of (corrections || []).slice(0, 3)) {
      const c = validateMemoryCorrection(raw);
      if (!c) continue;
      let row = null;
      if (c.memory_id) row = await this.env.DB.prepare(
        "SELECT id FROM dira_memories WHERE id=?").bind(c.memory_id).first();
      if (!row && c.match) row = await this.env.DB.prepare(
        "SELECT id FROM dira_memories WHERE event LIKE ? OR meaning LIKE ? ORDER BY id DESC LIMIT 1")
        .bind(`%${c.match}%`, `%${c.match}%`).first();
      if (!row) continue;
      await this.env.DB.prepare(
        "UPDATE dira_memories SET corrected=1, correction=? WHERE id=?")
        .bind(c.correction, row.id).run();
    }
  }

  async applyUserModelUpdates(updates, stageIndex) {
    await this.ensureSchema();
    for (const raw of (updates || []).slice(0, 1)) { // maks 1 update per konsolidasi, ditegakkan kode
      const update = validateUserModelUpdate(raw, stageIndex);
      if (!update) continue;
      const existing = await this.env.DB.prepare(
        "SELECT * FROM dira_user_model WHERE aspect=?").bind(update.aspect).first();
      const merged = mergeUserModel(existing, update);
      await this.env.DB.prepare(
        `INSERT INTO dira_user_model (aspect,category,conclusion,confidence,evidence,evidence_count,updated_at,last_evidence_day)
         VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(aspect) DO UPDATE SET category=excluded.category,
         conclusion=excluded.conclusion, confidence=excluded.confidence, evidence=excluded.evidence,
         evidence_count=excluded.evidence_count, updated_at=excluded.updated_at,
         last_evidence_day=excluded.last_evidence_day`)
        .bind(merged.aspect, merged.category, merged.conclusion, merged.confidence,
              merged.evidence, merged.evidence_count, merged.updated_at, merged.last_evidence_day || null).run();
    }
  }

  async retrieveMemories(text) {
    await this.ensureSchema();
    const words = [...new Set(String(text).toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 3))].slice(0, 12);
    const { results } = await this.env.DB.prepare(
      `SELECT * FROM dira_memories ORDER BY importance DESC, intensity DESC LIMIT 60`).all();
    const now = Date.now();
    return (results || []).map((m) => ({ ...m, score: scoreMemory(m, words, now) }))
      .filter(m => m.score > 0.12).sort((a, b) => b.score - a.score).slice(0, 6);
  }

  async runTool(state, req) {
    await this.ensureSchema();
    const name = req?.name || req?.tool || req?.function;
    const args = req?.args || req?.parameters || req?.arguments
      || Object.fromEntries(Object.entries(req || {}).filter(([k]) => !["name","tool","function"].includes(k)));
    let result, ok = true;
    try {
      if (name === "web_search") {
        if (!sanitizeSearchQuery(args.query || args.q || "")) throw new Error("query web_search kosong");
        result = await webSearch(this.env, args.query || args.q);
        if (result.error) throw new Error(result.error);
      }
      else if (name === "schedule_create") {
        const due = Number.isFinite(Number(args.due_in_minutes)) && args.due_in_minutes != null
          ? Date.now() + Math.max(1, Number(args.due_in_minutes)) * 60000
          : Date.parse(args.due_at);
        if (!Number.isFinite(due)) throw new Error("due_at/due_in_minutes tidak valid");
        if (due <= Date.now() + 30000) throw new Error(`due_at sudah lewat; sekarang ${new Date().toISOString()}, pakai due_in_minutes untuk waktu relatif`);
        // Maks 1 follow_up/check_in diri aktif per tema: cegah mesin nagging.
        if (["follow_up","check_in"].includes(args.kind || "follow_up") && (args.created_by || "self") === "self") {
          const theme = scheduleTheme(args.kind, args.title);
          const { results: active } = await this.env.DB.prepare(
            `SELECT id,kind,title FROM dira_schedules WHERE status='active' AND created_by='self' AND kind IN ('follow_up','check_in')`).all();
          const dup = (active || []).find((x) => scheduleTheme(x.kind, x.title) === theme);
          if (dup) { result = { id: dup.id, skipped: `follow_up tema ${theme} sudah aktif` }; await this.armAlarm(); throw Object.assign(new Error("__skip__"), { result }); }
        }
        const r = await this.env.DB.prepare(
          `INSERT INTO dira_schedules (created_by,kind,title,payload,due_at,recurrence,created_at) VALUES (?,?,?,?,?,?,?)`)
          .bind(args.created_by || "self", args.kind || "follow_up", String(args.title || "").slice(0, 200),
                String(args.payload || ""), due, args.recurrence || "once", Date.now()).run();
        result = { id: r.meta?.last_row_id, due_at: new Date(due).toISOString() };
        await this.armAlarm();
      } else if (name === "schedule_list") {
        const { results } = await this.env.DB.prepare(
          `SELECT id,kind,title,due_at,recurrence FROM dira_schedules WHERE status='active' ORDER BY due_at LIMIT 20`).all();
        result = results;
      } else if (name === "schedule_cancel") {
        await this.env.DB.prepare(`UPDATE dira_schedules SET status='cancelled' WHERE id=?`).bind(Number(args.id)).run();
        result = { cancelled: Number(args.id) };
      } else if (name === "search_memory") {
        result = (await this.retrieveMemories(args.query || "")).map(m => ({ id: m.id, event: memoryDisplay(m), meaning: m.meaning }));
      } else { ok = false; result = { error: "tool tidak dikenal" }; }
    } catch (e) { if (e.message === "__skip__") { ok = true; result = e.result; } else { ok = false; result = { error: String(e.message || e) }; } }
    const errText = ok ? (result?.errors?.length ? result.errors.join("; ").slice(0, 300) : null)
                       : String(result?.error || "").slice(0, 300);
    await this.env.DB.prepare(`INSERT INTO dira_tool_log (tool,args,ok,created_at,error) VALUES (?,?,?,?,?)`)
      .bind(String(name), JSON.stringify(args).slice(0, 500), ok ? 1 : 0, Date.now(), errText).run().catch(() => {});
    return { name, ok, result };
  }

  async recentContext() {
    // Konteks obrolan memudar: hanya pertukaran <6 jam terakhir yang masih
    // "di kepala"; lebih lama dari itu hanya ingatan terpilih yang tinggal.
    await this.ensureSchema();
    const { results } = await this.env.DB.prepare(
      "SELECT user_text, reply, created_at FROM dira_episodes ORDER BY id DESC LIMIT 6").all();
    const rows = (results || []).reverse();
    const last = rows[rows.length - 1];
    if (!last || Date.now() - last.created_at > 6 * 3600000)
      return "Konteks obrolan terakhir sudah lama berlalu dan memudar. Jangan mengungkit topik lama seolah masih berlangsung; hanya ingatan relevan di bawah yang masih kamu pegang, dan topik lama hanya hidup lagi bila dia mengungkitnya atau benar-benar relevan.";
    const fresh = rows.filter((r) => Date.now() - r.created_at <= 6 * 3600000);
    return "Riwayat obrolan terakhir yang masih segar di kepalamu. LABEL PEMBICARA WAJIB DIPATUHI: baris [ARON] adalah ucapan user, baris [DIRA] adalah ucapanmu sendiri. Jangan pernah menganggap ucapan [DIRA] sebagai ucapan Aron atau sebaliknya:\n"
      + fresh.map((r) => `[ARON] ${String(r.user_text).slice(0, 160)}\n[DIRA] ${String(r.reply).slice(0, 160)}`).join("\n");
  }

  async perceive(state, health, eventText) {
    const memories = await this.retrieveMemories(eventText);
    const recentContext = await this.recentContext();
    const userModel = await this.loadUserModel(6, 500).catch(() => "");
    const userFacts = await this.loadUserFacts().catch(() => "");
    const nowIso = new Date().toLocaleString("sv-SE", { timeZone: "Asia/Jakarta" }).replace(" ", "T") + "+07:00";
    let messages = [
      { role: "system", content: perceptionPrompt(state, memories, nowIso, recentContext, userModel, userFacts) },
      { role: "user", content: `[PESAN TERBARU DARI ARON, user] ${eventText}` },
    ];
    let perception = null;
    for (let round = 0; round < 3; round++) {
      const { text } = await callLLM(this.env, health, "perception", messages, { json: true, temperature: 0.4 });
      perception = parseJsonLoose(text);
      if (!perception) throw new Error("persepsi bukan JSON valid");
      const reqs = (perception.tool_requests || []).slice(0, 3);
      if (!reqs.length || round === 2) break;
      const results = [];
      for (const req of reqs) results.push(await this.runTool(state, req));
      messages = [...messages,
        { role: "assistant", content: JSON.stringify(perception) },
        { role: "user", content: `Hasil tool: ${JSON.stringify(results).slice(0, 6000)}\nTafsirkan hasil itu dan keluarkan persepsi final JSON yang sama formatnya, tool_requests kosong kecuali benar-benar perlu lagi.` }];
    }
    return perception;
  }

  async handleEvent(eventText, { internal = false, delayedReply = false, silentInternal = false } = {}) {
    await this.ensureSchema();
    const state = await this.loadState();
    const health = await this.loadHealth();
    let perception, bubbles = [];
    try {
      perception = await this.perceive(state, health, eventText);
    } catch (e) {
      await this.saveHealth(health);
      if (!internal && state.chat_id)
        await sendBubbles(this.env, state.chat_id, ["kepalaku lagi penuh banget, aku nggak bisa mikir jernih sekarang. sebentar ya, nanti aku balik lagi"]);
      return { ok: false, error: String(e.message || e) };
    }
    applyEmotionShift(state, perception.my_emotion_shift);
    if (state.location?.user_place === "klinik" && state.location?.dira_place && state.location.dira_place !== "Jakarta Selatan") {
      state.location.user_place = state.location.dira_place;
      state.location.dira_place = "Jakarta Selatan";
    }
    applyLocationUpdate(state, perception.location_update);
    for (const k of ["hunger","thirst","fatigue","pain","sleepiness","comfort","desire"]) {
      const delta = Math.max(-0.35, Math.min(0.35, Number(perception.body_shift?.[k]) || 0));
      if (delta) state.body[k] = clamp01((state.body[k] ?? 0) + delta);
    }
    // Larangan topik dari ucapan Aron sendiri (deterministik + persepsi).
    if (!internal) {
      const ban = detectTopicBan(eventText) || (perception.topic_ban ? canonicalTopic(perception.topic_ban) : null);
      if (ban) addTopicBan(state, ban);
    }
    const gate = gateInitiative(perception, state);
    if (gate.act) state.recent_initiatives = [...(state.recent_initiatives || []), perception.initiative.type].slice(-6);
    state.social_need = clamp01(state.social_need - 0.25);
    state.last_interaction_at = Date.now();
    let delayed = false;
    if (perception.reply_timing === "delay" && !internal && !delayedReply && state.chat_id) {
      // Tunda sungguhan: jadwal diri internal yang saat jatuh tempo
      // menghasilkan balasan atas pesan ini, bukan diam selamanya.
      delayed = true;
      const minutes = computeDelayMinutes(state);
      await this.runTool(state, { name: "schedule_create", args: {
        kind: "delayed_reply", title: "Membalas pesan yang tertunda",
        payload: JSON.stringify({ eventText: String(eventText).slice(0, 3000) }),
        due_in_minutes: minutes, recurrence: "once", created_by: "self" } }).catch(() => {});
    }
    if (!delayed && !silentInternal && perception.reply_timing !== "stay_silent" && state.chat_id) {
      try {
        const { text } = await callLLM(this.env, health, "expression", [
          { role: "system", content: expressionPrompt(state, perception, gate,
              await this.loadUserModel(6, 500).catch(() => ""),
              await this.loadUserFacts().catch(() => "")) },
          { role: "user", content: `[PESAN TERBARU DARI ARON, user] ${eventText}` },
        ], { temperature: 0.8 });
        bubbles = trimBubbles(splitBubbles(text));
      } catch { bubbles = ["aku dengerin kamu, ceritain pelan-pelan aja"]; }
      if (bubbles.some((b) => isHealthTopic(b))) state.last_health_nag_at = Date.now();
      await sendBubbles(this.env, state.chat_id, bubbles);
    }
    await this.saveState(state);
    await this.saveHealth(health);
    const job = { job_id: jobIdFor(eventText, bubbles.join("\n\n")),
                  eventText, perception, reply: bubbles.join("\n\n"), internal,
                  context: interactionContext(state) };
    try { await this.env.MEMORY_QUEUE.send(job); }
    catch { this.ctx.waitUntil(this.consolidate(job).catch(() => {})); }
    await this.armAlarm();
    return { ok: true, bubbles, delayed };
  }

  async consolidate(job) {
    await this.ensureSchema();
    const state = await this.loadState();
    const health = await this.loadHealth();
    const jobId = job.job_id || jobIdFor(job.eventText, job.reply || "", 0);
    const inserted = await this.env.DB.prepare(
      `INSERT OR IGNORE INTO dira_episodes (user_text,perception,reply,created_at,context,job_id) VALUES (?,?,?,?,?,?)`)
      .bind(String(job.eventText).slice(0, 4000), JSON.stringify(job.perception).slice(0, 8000),
            String(job.reply || "").slice(0, 4000), Date.now(), job.context || "telegram", jobId).run();
    if (!inserted.meta?.changes) return { ok: true, duplicate: true }; // retry antrean: jangan catat/konsolidasi dua kali
    let out = null;
    try {
      const { text } = await callLLM(this.env, health, "consolidation", [
        { role: "system", content: consolidationPrompt(state, new Date().toLocaleString("sv-SE", { timeZone: "Asia/Jakarta" }).replace(" ", "T") + "+07:00",
            await this.loadUserModel().catch(() => ""),
            await this.loadUserFacts(800).catch(() => ""),
            (await this.env.DB.prepare("SELECT id, event, corrected, correction FROM dira_memories ORDER BY id DESC LIMIT 10").all().catch(() => ({ results: [] }))).results || []) },
        { role: "user", content: `[UCAPAN ARON, user] ${job.eventText}\n[PERSEPSIKU, Dira] ${JSON.stringify(job.perception)}\n[UCAPANKU SENDIRI, Dira] ${job.reply}` },
      ], { json: true, temperature: 0.3 });
      out = parseJsonLoose(text);
    } catch { /* konsolidasi gagal tidak boleh merusak state */ }
    if (out) {
      if (out.memory?.event) {
        const m = out.memory;
        await this.env.DB.prepare(
          `INSERT INTO dira_memories (kind,event,felt,valence,intensity,triggers,meaning,resolved,importance,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`)
          .bind(m.kind || "episodic", String(m.event).slice(0, 1000), String(m.felt || ""),
                Math.max(-1, Math.min(1, Number(m.valence) || 0)), clamp01(m.intensity ?? 0.5),
                JSON.stringify(m.triggers || []), String(m.meaning || "").slice(0, 1000),
                m.resolved ? 1 : 0, clamp01(m.importance ?? 0.5), Date.now()).run();
        // konteks fisik/telegram ditandai di pemicu ingatan
        await this.env.DB.prepare(
          "UPDATE dira_memories SET triggers=? WHERE id=(SELECT MAX(id) FROM dira_memories)")
          .bind(JSON.stringify([...(m.triggers || []), `konteks:${job.context || "telegram"}`])).run().catch(() => {});
      }
      const r = state.relationship;
      for (const k of ["trust","closeness","safety","affection_bond","commitment","respect","unresolved_hurt"]) {
        // Naik pelan (maks +0.015/episode, makin lambat mendekati 1),
        // turun bisa lebih cepat: kepercayaan dibangun lama, rusak cepat.
        let d = Math.max(-0.05, Math.min(0.015, Number(out.relationship_shift?.[k]) || 0));
        if (d > 0 && k !== "unresolved_hurt") d *= (1 - r[k]);
        r[k] = clamp01(r[k] + d);
      }
      if (out.consent?.user) r.consent_user = true;
      if (out.consent?.self) r.consent_self = true;
      if (out.initiative_feedback?.type) {
        const t = out.initiative_feedback.type;
        const d = Math.max(-0.15, Math.min(0.15, Number(out.initiative_feedback.delta) || 0));
        state.initiative_preferences[t] = Math.max(-1, Math.min(1, (state.initiative_preferences[t] || 0) + d));
      }
      await this.applyUserModelUpdates(out.user_model_updates, r.stage_index).catch(() => {});
      await this.applyFactUpdates(out.fact_updates).catch(() => {});
      await this.applyMemoryCorrections(out.memory_corrections).catch(() => {});
      if (out.diary) await this.env.DB.prepare(`INSERT INTO dira_diary (entry,created_at) VALUES (?,?)`)
        .bind(String(out.diary).slice(0, 4000), Date.now()).run();
      for (const s of (out.schedules || []).slice(0, 1))
        await this.runTool(state, { name: "schedule_create", args: { ...s, created_by: "self" } }).catch(() => {});
      const cnt = await this.env.DB.prepare(`SELECT COUNT(*) AS c FROM dira_episodes`).first();
      const adv = advanceStage(r, cnt?.c || 0);
      if (adv.milestone) {
        await this.env.DB.prepare(
          `INSERT INTO dira_memories (kind,event,felt,valence,intensity,triggers,meaning,resolved,importance,created_at) VALUES ('relational',?,?,?,?,?,?,?,?,?)`)
          .bind(`Hubungan kami naik tahap jadi ${adv.milestone.stage}`, "hangat, bangga", 0.9, 0.9,
                JSON.stringify(["tahap hubungan", adv.milestone.stage]),
                "sejarah kami bertumbuh dan kami memilih satu sama lain lagi", 1, 1, Date.now()).run();
        await this.env.DB.prepare(`INSERT INTO dira_diary (entry,created_at) VALUES (?,?)`)
          .bind(`hari ini kami resmi ${adv.milestone.stage}. aku senang, dan agak deg-degan.`, Date.now()).run();
      }
    }
    await this.saveState(state);
    await this.saveHealth(health);
    await this.armAlarm();
    return { ok: true };
  }

  async armAlarm() {
    await this.ensureSchema().catch(() => {});
    let next = Date.now() + 30 * 60000; // heartbeat 30 menit
    try {
      const row = await this.env.DB.prepare(
        `SELECT MIN(due_at) AS d FROM dira_schedules WHERE status='active'`).first();
      if (row?.d) next = Math.min(next, Math.max(Date.now() + 5000, row.d));
    } catch {}
    await this.ctx.storage.setAlarm(next);
  }

  async tick({ daily = false } = {}) {
    await this.ensureSchema();
    const state = await this.loadState();
    if (!state.chat_id) { await this.armAlarm(); return { ok: true, skipped: "belum ada chat pemilik" }; }
    const now = Date.now();
    const { results: due } = await this.env.DB.prepare(
      `SELECT * FROM dira_schedules WHERE status='active' AND due_at<=? ORDER BY due_at LIMIT 5`).bind(now).all();
    for (const s of due || []) {
      // Sapaan diri (bukan pengingat Aron, bukan balasan tertunda)
      // menghormati jam tenang: tunda sampai 07.05 Jakarta.
      if (isQuietHour(now) && !["reminder_user","delayed_reply"].includes(s.kind)) {
        await this.env.DB.prepare(`UPDATE dira_schedules SET due_at=? WHERE id=?`)
          .bind(nextQuietEnd(now), s.id).run();
        continue;
      }
      const nextDue = nextRecurrenceDue(s, now);
      if (nextDue) await this.env.DB.prepare(`UPDATE dira_schedules SET due_at=? WHERE id=?`).bind(nextDue, s.id).run();
      else await this.env.DB.prepare(`UPDATE dira_schedules SET status='done' WHERE id=?`).bind(s.id).run();
      if (s.kind === "delayed_reply") {
        let original = "";
        try { original = JSON.parse(s.payload || "{}").eventText || ""; } catch {}
        if (original) await this.handleEvent(
          `[balasan tertunda: tadi kamu menunda membalas karena keadaanmu; sekarang balas pesan dia ini dengan natural, akui jedanya seperlunya tanpa drama]\n${original}`,
          { internal: true, delayedReply: true });
        continue;
      }
      const silentKind = ["diary","reflection"].includes(s.kind);
      await this.handleEvent(
        `[kejadian internal: jadwal ${s.kind} jatuh tempo — "${s.title}"${s.payload ? ` (${s.payload})` : ""}. ${silentKind ? "Ini untuk diary/refleksimu sendiri: tulis diary, JANGAN kirim pesan ke Aron." : "Sampaikan/tindaklanjuti dengan kata-katamu sendiri, natural, bukan notifikasi mesin."}]`,
        { internal: true, silentInternal: silentKind });
    }
    if (daily) {
      await this.handleEvent(
        "[kejadian internal: refleksi harian. Tulis diary dan pikirkan hubungan serta harimu sendiri; JANGAN kirim pesan ke Aron dari refleksi ini.]",
        { internal: true, silentInternal: true });
    } else if (!(due || []).length) {
      const decision = proactiveDecision(state, now);
      if (decision.act) {
        state.proactive = { day: jakartaDay(now),
          count: (state.proactive?.day === jakartaDay(now) ? state.proactive.count : 0) + 1, last_at: now };
        await this.saveState(state);
        await this.env.DB.prepare(`INSERT INTO dira_proactive_log (reason,created_at) VALUES (?,?)`)
          .bind(decision.reason, now).run().catch(() => {});
        await this.handleEvent(
          "[kejadian internal: kamu ingin menyapa duluan karena kebutuhan ditemani/penasaran/kangen/hal menggantung. Sapa natural sesuai tahap hubungan, jangan menuntut balasan.]",
          { internal: true });
      }
    }
    await this.armAlarm();
    return { ok: true };
  }

  async alarm() { await this.tick().catch(() => {}); }

  async commandText(raw) {
    await this.ensureSchema();
    const cmd = String(raw || "").trim().toLowerCase().replace(/^\//, "").split(/[\s@]/)[0];
    const state = await this.loadState();
    const r = state.relationship;
    const stage = STAGES[r.stage_index] || STAGES[0];
    const count = async (sql) => (await this.env.DB.prepare(sql).first())?.c || 0;
    if (cmd === "bantuan" || cmd === "help" || cmd === "start") {
      return "🔍 Command belakang layar Dira (khusus kamu):\n\n"
        + TELEGRAM_COMMANDS.map((c) => `/${c.command} — ${c.description}`).join("\n")
        + "\n\nDi luar command ini, ngobrol saja seperti biasa.";
    }
    if (cmd === "status") {
      const episodes = await count("SELECT COUNT(*) AS c FROM dira_episodes");
      const memories = await count("SELECT COUNT(*) AS c FROM dira_memories");
      const top = Object.entries(state.emotions).sort((a, b) => b[1] - a[1])[0];
      return `🌿 Status Dira\n\nTahap hubungan: ${stage.label}\nMood: ${state.mood.toFixed(2)} (dari -1 sampai 1)\nEnergi: ${bar(state.energy)} ${pct(state.energy)}\nKebutuhan sosial: ${bar(state.social_need)} ${pct(state.social_need)}\nEmosi terkuat: ${EMOTION_ID[top[0]] || top[0]} ${pct(top[1])}\nEpisode obrolan: ${episodes}\nIngatan tersimpan: ${memories}\nTerakhir kamu chat: ${fmtTime(state.last_user_at)}\nSapaan proaktif hari ini: ${state.proactive?.count || 0}/3`;
    }
    if (cmd === "hubungan") {
      const episodes = await count("SELECT COUNT(*) AS c FROM dira_episodes");
      const ev = evaluateStage(r, episodes);
      const open = opennessProfile(r);
      const next = STAGES[r.stage_index + 1];
      const lines = [
        `💞 Hubungan dengan Dira`, ``,
        `Tahap sekarang: ${stage.label} (${r.stage_index + 1}/${STAGES.length})`,
        `Skor hubungan: ${relationshipScore(r).toFixed(3)}`,
        `Episode bersama: ${episodes}`, ``,
        `Kepercayaan ${bar(r.trust)} ${pct(r.trust)}`,
        `Kedekatan ${bar(r.closeness)} ${pct(r.closeness)}`,
        `Rasa aman ${bar(r.safety)} ${pct(r.safety)}`,
        `Ikatan sayang ${bar(r.affection_bond)} ${pct(r.affection_bond)}`,
        `Komitmen ${bar(r.commitment)} ${pct(r.commitment)}`,
        `Rasa hormat ${bar(r.respect)} ${pct(r.respect)}`,
        `Luka belum selesai ${bar(r.unresolved_hurt)} ${pct(r.unresolved_hurt)}`, ``,
        `Keterbukaan: ${pct(open.openness)} · Toleransi: ${pct(open.tolerance)}`,
        `Kedalaman obrolan: ${open.depth}`, ``,
      ];
      if (next) {
        lines.push(`Tahap berikutnya: ${next.label}`);
        lines.push(`Syarat: skor ≥ ${next.minScore}, episode ≥ ${next.minEpisodes}${next.consent ? ", persetujuan dua pihak" : ""}`);
        if (next.consent) lines.push(`Persetujuanmu: ${r.consent_user ? "ya" : "belum"} · Persetujuan Dira: ${r.consent_self ? "ya" : "belum"}`);
        lines.push(`Status naik tahap: ${ev.ready ? "siap" : ev.reason}`);
      } else lines.push("Sudah tahap terakhir: istri virtual.");
      if (r.milestones?.length) lines.push("", "Milestone:", ...r.milestones.map((m) => `• ${m.stage} — ${fmtTime(Date.parse(m.at))}`));
      return lines.join("\n");
    }
    if (cmd === "emosi") {
      const rows = EMOTIONS.map((e) => [e, state.emotions[e] || 0]).sort((a, b) => b[1] - a[1])
        .map(([e, v]) => `${EMOTION_ID[e] || e} ${bar(v)} ${pct(v)}`);
      return `🎭 Emosi aktif Dira\n\n${rows.join("\n")}\n\nMood: ${state.mood.toFixed(2)}\nEnergi: ${pct(state.energy)} · Kebutuhan sosial: ${pct(state.social_need)}\n\nEmosi meluruh sendiri seiring waktu; yang di atas adalah sisa yang masih aktif sekarang.`;
    }
    if (cmd === "ingatan") {
      const { results } = await this.env.DB.prepare(
        "SELECT * FROM dira_memories ORDER BY created_at DESC LIMIT 10").all();
      if (!results?.length) return "🧠 Ingatan Dira masih kosong. Ngobrol saja, hal yang berarti akan dia simpan.";
      return "🧠 Ingatan terakhir Dira\n\n" + results.map((m, i) =>
        `${i + 1}. [${m.kind}] ${memoryDisplay(m)}${m.corrected ? " (sudah diluruskan)" : ""}\n   rasa: ${m.felt || "-"} · intensitas ${pct(m.intensity)} · ${m.valence >= 0 ? "menyenangkan" : "menyakitkan"} · ${m.resolved ? "selesai" : "belum selesai"}\n   ${fmtTime(m.created_at)}`).join("\n\n");
    }
    if (cmd === "jadwal") {
      const { results } = await this.env.DB.prepare(
        "SELECT * FROM dira_schedules WHERE status='active' ORDER BY due_at LIMIT 15").all();
      if (!results?.length) return "🗓️ Tidak ada jadwal aktif. Minta Dira mengingatkan sesuatu, atau dia akan menjadwalkan dirinya sendiri bila ada yang menggantung.";
      return "🗓️ Jadwal aktif\n\n" + results.map((s) =>
        `• [${s.kind}] ${s.title}\n  ${fmtTime(s.due_at)} · oleh ${s.created_by === "user" ? "kamu" : "Dira sendiri"} · ${s.recurrence}`).join("\n");
    }
    if (cmd === "diary") {
      const { results } = await this.env.DB.prepare(
        "SELECT * FROM dira_diary ORDER BY created_at DESC LIMIT 5").all();
      if (!results?.length) return "📔 Diary Dira masih kosong.";
      return "📔 Diary Dira\n\n" + results.map((d) => `${fmtTime(d.created_at)}\n${d.entry}`).join("\n\n");
    }
    if (cmd === "lokasi") {
      const loc = state.location || {};
      return `📍 Keadaan lokasi\n\nDira di: ${loc.dira_place || "belum jelas"}\nKamu di: ${loc.user_place || "belum jelas"}\nKeadaan: ${loc.together ? `satu tempat${loc.place ? ` di ${loc.place}` : ""} — interaksi fisik langsung` : "berjauhan — komunikasi lewat Telegram"}\nTerakhir diperbarui: ${fmtTime(loc.updated_at)}\n\nSatu realitas: kamu ada secara fisik di dunia Dira; berjauhan berarti Telegram, satu tempat berarti bertemu langsung.`;
    }
    if (cmd === "fakta") {
      const { results } = await this.env.DB.prepare(
        "SELECT * FROM dira_user_facts ORDER BY key").all();
      if (!results?.length) return "📌 Dira belum menyimpan fakta dasar tentang kamu — namamu pun belum. Bilang saja secara eksplisit, mis. \"namaku ...\", nanti dia simpan dan selalu ingat.";
      return "📌 Fakta dasar kamu yang Dira simpan\n(dari pernyataan/koreksimu sendiri; koreksi lewat obrolan)\n\n"
        + results.map((f) => `• ${f.key.replaceAll("_", " ")}: ${f.value}`).join("\n");
    }
    if (cmd === "tentangku") {
      const facts = await this.loadUserFacts(800).catch(() => "");
      const { results } = await this.env.DB.prepare(
        "SELECT * FROM dira_user_model ORDER BY confidence DESC, updated_at DESC LIMIT 20").all();
      const factsBlock = facts ? `📌 Fakta dasar:\n${facts}\n\n` : "";
      if (!results?.length) return factsBlock + "🪞 Dira belum punya pemahaman personal tentang kamu. Ini terpisah dari ingatan kejadian: isinya kesimpulan pola tentang siapa kamu, terbentuk pelan-pelan dari obrolan.";
      return factsBlock + "🪞 Pemahaman Dira tentang kamu\n(kesimpulan pola, bukan arsip kejadian; bisa salah, koreksi saja lewat obrolan)\n\n"
        + results.map((m) => `• [${m.category}] ${m.conclusion}\n  keyakinan ${pct(m.confidence)} · ${m.evidence_count} bukti${m.evidence ? ` · ${m.evidence}` : ""}`).join("\n");
    }
    if (cmd === "pool") {
      const health = await this.loadHealth();
      const entries = Object.entries(health);
      const providers = [
        ["Gemini", parseKeys(this.env.GEMINI_KEYS).length],
        ["Groq", parseKeys(this.env.GROQ_KEYS).length],
        ["Mistral", parseKeys(this.env.MISTRAL_KEYS).length],
        ["OpenRouter", parseKeys(this.env.OPENROUTER_API_KEY).length],
        ["Xkiro", parseKeys(this.env.XKIRO_API_KEY).length],
      ].map(([n, c]) => `${n}: ${c} key`).join("\n");
      const cooling = entries.filter(([, h]) => h.cooldown_until > Date.now());
      return `🧩 LLM pool\n\n${providers}\nWorkers AI: binding aktif\n\nKandidat yang sedang cooldown: ${cooling.length}`
        + (cooling.length ? "\n" + cooling.map(([id, h]) => `• ${id} sampai ${fmtTime(h.cooldown_until)} (${h.last_error || "error"})`).join("\n") : "\nSemua kandidat sehat / belum pernah gagal.");
    }
    return null;
  }

  async resetData() {
    await this.ensureSchema();
    for (const t of ["dira_memories","dira_episodes","dira_diary","dira_schedules","dira_tool_log","dira_proactive_log","dira_user_model","dira_user_facts"])
      await this.env.DB.prepare(`DELETE FROM ${t}`).run().catch(() => {});
    await this.ctx.storage.deleteAll();
    this.schemaReady = false;
    // Catatan: antrean MEMORY_QUEUE dan indeks VECTORIZE tidak bisa
    // dikosongkan lewat binding; pesan antrean lama akan gagal aman
    // di konsolidasi, vektor lama tidak dibaca kode ini.
    return { ok: true, note: "D1 dira_* dikosongkan, DO storage dihapus; queue/vectorize tidak bisa dipurge via binding" };
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/message") {
      const { chatId, text, media } = await request.json();
      const state = await this.loadState();
      state.chat_id = chatId; state.last_user_at = Date.now();
      await this.saveState(state);
      let eventText = text;
      if (media?.fileId) {
        await telegram(this.env, "sendChatAction", { chat_id: chatId, action: "typing" }).catch(() => {});
        const seen = await perceiveMedia(this.env, media);
        eventText = composeMediaEvent({ kind: media.kind, caption: text || "",
          perception: seen.ok ? seen.text : "", failure: seen.ok ? "" : seen.failure });
      }
      const r = await this.handleEvent(eventText);
      return Response.json(r);
    }
    if (url.pathname === "/claim") {
      const { updateId, messageId, edited } = await request.json().catch(() => ({}));
      return Response.json(await this.claimUpdate(updateId ?? null, messageId ?? null, !!edited));
    }
    if (url.pathname === "/consolidate") return Response.json(await this.consolidate(await request.json()));
    if (url.pathname === "/tick") {
      const body = await request.json().catch(() => ({}));
      return Response.json(await this.tick(body));
    }
    if (url.pathname === "/command") {
      const { chatId, text } = await request.json();
      const state = await this.loadState();
      state.chat_id = chatId;
      await this.saveState(state);
      return Response.json({ text: await this.commandText(text) });
    }
    if (url.pathname === "/reset") return Response.json(await this.resetData());
    if (url.pathname === "/health") {
      const s = await this.loadState();
      return Response.json({ ok: true, stage: s.relationship.status, chat_known: !!s.chat_id });
    }
    return new Response("not found", { status: 404 });
  }
}

// ---------- Worker entry ----------
function diraStub(env) {
  return env.CONVERSATION_SESSIONS.get(env.CONVERSATION_SESSIONS.idFromName("dira-owner"));
}
const json = (obj, status = 200) => Response.json(obj, { status });

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/health") return json({ ok: true, service: "dira", persona: "Nadira" });

    if (url.pathname === "/telegram/webhook" && request.method === "POST") {
      if (env.TELEGRAM_WEBHOOK_SECRET
          && request.headers.get("x-telegram-bot-api-secret-token") !== env.TELEGRAM_WEBHOOK_SECRET)
        return json({ ok: false }, 401);
      const update = await request.json().catch(() => ({}));
      const msg = update.message || update.edited_message;
      if (!msg?.chat?.id) return json({ ok: true });
      const allowed = parseIdList(env.ADMIN_TELEGRAM_USER_IDS);
      if (!allowed.includes(msg.from?.id)) return json({ ok: true }); // diam ke orang lain
      const edited = !!update.edited_message && !update.message;
      const claim = await diraStub(env).fetch("https://dira/claim", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ updateId: update.update_id ?? null,
          messageId: msg.message_id ?? null, edited }),
      }).then(r => r.json()).catch(() => ({}));
      if (claim.duplicate || claim.editedKnown) return json({ ok: true }); // sudah diproses
      const rawText = (msg.text || "").trim();
      if (/^\/(status|hubungan|emosi|ingatan|jadwal|diary|pool|lokasi|tentangku|fakta|bantuan|help|start)(@\w+)?(\s|$)/i.test(rawText)) {
        ctx.waitUntil((async () => {
          const r = await diraStub(env).fetch("https://dira/command", {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ chatId: msg.chat.id, text: rawText }),
          });
          const out = await r.json().catch(() => ({}));
          if (out.text) await telegram(env, "sendMessage", { chat_id: msg.chat.id, text: out.text });
        })().catch(() => {}));
        return json({ ok: true });
      }
      const media = extractMedia(msg);
      let text = msg.text || msg.caption || "";
      if (edited && text) text = `[dia menyunting pesannya menjadi:] ${text}`;
      if (!media && !text) {
        const kind = msg.sticker ? "stiker" : msg.video || msg.video_note ? "video" : "pesan non-teks";
        text = `[dia mengirim ${kind}; kamu belum bisa melihatnya langsung, tanggapi jujur dan hangat, minta diceritakan bila perlu]`;
      }
      // Balas Telegram cepat; proses (termasuk unduh+persepsi media) di latar.
      ctx.waitUntil(diraStub(env).fetch("https://dira/message", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ chatId: msg.chat.id, text,
          media: media ? { kind: media.kind, fileId: media.fileId, mimeType: media.mimeType,
                           fileSize: media.fileSize, duration: media.duration || null } : null }),
      }).catch(() => {}));
      return json({ ok: true });
    }

    if (url.pathname.startsWith("/admin/")) {
      const adminOk = (env.ADMIN_AUTH_SECRET && request.headers.get("x-admin-secret") === env.ADMIN_AUTH_SECRET)
        || (env.ONE_TIME_SETUP_TOKEN && request.headers.get("x-setup-token") === env.ONE_TIME_SETUP_TOKEN);
      if (!adminOk)
        return json({ ok: false, error: "unauthorized" }, 401);
      if (url.pathname === "/admin/reset-data" && request.method === "POST") {
        const r = await diraStub(env).fetch("https://dira/reset", { method: "POST" });
        return json(await r.json());
      }
      if (url.pathname === "/admin/setup-webhook" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const webhookUrl = body.url || `${url.origin}/telegram/webhook`;
        const r = await telegram(env, "setWebhook", {
          url: webhookUrl, secret_token: env.TELEGRAM_WEBHOOK_SECRET || undefined,
          allowed_updates: ["message", "edited_message"], drop_pending_updates: true,
        });
        await telegram(env, "setMyCommands", { commands: TELEGRAM_COMMANDS });
        await telegram(env, "setMyName", { name: "Nadira" });
        await telegram(env, "setMyDescription", { description: "Nadira, dipanggil Dira. Dokter umum virtual yang hidup di dunia digital." });
        await telegram(env, "setMyShortDescription", { short_description: "Dira, companion virtualmu." });
        return json({ ok: !!r.ok, webhook_url: webhookUrl, telegram: r.description || r });
      }
      if (url.pathname === "/admin/health") {
        const r = await diraStub(env).fetch("https://dira/health");
        return json(await r.json());
      }
    }
    return json({ ok: false, error: "not found" }, 404);
  },

  async scheduled(event, env, ctx) {
    // Cron lama companion-engine: "0 2 * * *" UTC. Refleksi/diary harian.
    ctx.waitUntil(diraStub(env).fetch("https://dira/tick", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ daily: true }),
    }).catch(() => {}));
  },

  async queue(batch, env) {
    for (const msg of batch.messages) {
      try {
        const r = await diraStub(env).fetch("https://dira/consolidate", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify(msg.body),
        });
        if (!r.ok) throw new Error(`consolidate ${r.status}`);
        msg.ack();
      } catch { msg.retry({ delaySeconds: 60 }); }
    }
  },
};
