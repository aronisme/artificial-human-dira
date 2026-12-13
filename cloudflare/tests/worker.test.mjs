import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseKeys, parseIdList, parseJsonLoose, sanitizeSearchQuery, splitBubbles,
  defaultState, decayEmotions, applyEmotionShift, opennessProfile,
  evaluateStage, advanceStage, gateInitiative, isQuietHour, proactiveDecision,
  buildPool, extractMedia, composeMediaEvent, bytesToBase64, perceiveMedia,
  physicalProfile, applyLocationUpdate, interactionContext, validateUserModelUpdate,
  mergeUserModel, formatUserModel, TELEGRAM_COMMANDS, SOUL,
  validateUserFact, formatUserFacts, validateMemoryCorrection,
  applyMemoryCorrection, memoryDisplay, scoreMemory, soulBlock, soulBlockLite,
  deriveMood, stableHash, jobIdFor, nextRecurrenceDue, computeDelayMinutes,
  trimBubbles, detectTopicBan, addTopicBan, topicIsBanned, healthNagAllowed,
  canonicalAspect, scheduleTheme, nextQuietEnd, webSearch,
} from "../src/worker.js";

test("parseKeys: JSON array, koma, newline", () => {
  assert.deepEqual(parseKeys('["a","b"]'), ["a", "b"]);
  assert.deepEqual(parseKeys("a,b\nc;d"), ["a", "b", "c", "d"]);
  assert.deepEqual(parseKeys(""), []);
  assert.deepEqual(parseIdList("123, 456"), [123, 456]);
});

test("parseJsonLoose dan sanitasi query", () => {
  assert.deepEqual(parseJsonLoose('```json\n{"a":1}\n```'), { a: 1 });
  assert.equal(parseJsonLoose("bukan json"), null);
  assert.equal(sanitizeSearchQuery("harga kopi email@x.com 081234567890"), "harga kopi");
});

test("splitBubbles", () => {
  assert.deepEqual(splitBubbles("halo\n\napa kabar"), ["halo", "apa kabar"]);
  assert.deepEqual(splitBubbles("satu aja"), ["satu aja"]);
});

test("emosi meluruh dan geseran dibatasi", () => {
  const s = defaultState(0);
  s.emotions.anger = 1;
  decayEmotions(s, 8 * 3600000); // waktu paruh anger 8 jam
  assert.ok(Math.abs(s.emotions.anger - 0.5) < 0.01);
  applyEmotionShift(s, { joy: 5, bogus: 1 });
  assert.equal(s.emotions.joy, 0.35);
});

test("keterbukaan tumbuh mengikuti tahap, luka menutup", () => {
  const early = defaultState().relationship;
  const wife = { ...early, stage_index: 8, trust: 1, safety: 1, respect: 1, affection_bond: 1 };
  assert.ok(opennessProfile(wife).openness > opennessProfile(early).openness);
  assert.ok(opennessProfile(wife).tolerance > opennessProfile(early).tolerance);
  assert.match(opennessProfile(wife).depth, /suami-istri/);
  assert.ok(opennessProfile({ ...wife, unresolved_hurt: 0.9 }).openness < opennessProfile(wife).openness);
});

test("hubungan tidak melompat, romantis butuh persetujuan", () => {
  const r = { ...defaultState().relationship, trust: 1, closeness: 1, safety: 1,
              affection_bond: 1, commitment: 1, respect: 1 };
  const adv = advanceStage({ ...r }, 5000);
  assert.equal(adv.relationship.status, "teman"); // satu tahap saja
  const romantic = { ...r, stage_index: 3, status: "sahabat" };
  assert.equal(evaluateStage(romantic, 5000).ready, false);
  assert.equal(evaluateStage({ ...romantic, consent_user: true, consent_self: true }, 5000).ready, true);
  assert.equal(evaluateStage({ ...r, unresolved_hurt: 0.9 }, 5000).ready, false);
});

test("rem inisiatif: serius menahan, santai lolos, pengulangan diredam", () => {
  const s = defaultState();
  const playful = { initiative: { type: "playful", strength: 0.7 }, appraisal: { hurt: 0.9 },
                    speaker: { perceived_emotions: ["sadness"] } };
  assert.equal(gateInitiative(playful, s).act, false);
  const calm = { initiative: { type: "follow_up_question", strength: 0.65 }, appraisal: {},
                 speaker: { perceived_emotions: ["joy"] } };
  assert.equal(gateInitiative(calm, s).act, true);
  s.recent_initiatives = ["playful"];
  const repeat = { initiative: { type: "playful", strength: 0.6 }, appraisal: {}, speaker: {} };
  assert.equal(gateInitiative(repeat, s).act, false);
});

test("jam tenang dan rem proaktif", () => {
  // 2026-12-12T17:00Z = 00:00 WIB -> jam tenang; 03:00Z = 10:00 WIB -> tidak.
  assert.equal(isQuietHour(Date.UTC(2026, 11, 12, 17)), true);
  assert.equal(isQuietHour(Date.UTC(2026, 11, 12, 3)), false);
  const s = defaultState();
  s.social_need = 1; s.emotions.affection = 1; s.last_user_at = Date.UTC(2026, 11, 11, 3);
  assert.equal(proactiveDecision(s, Date.UTC(2026, 11, 12, 3)).act, true);
  s.proactive = { day: "2026-12-12", count: 3, last_at: null };
  assert.equal(proactiveDecision(s, Date.UTC(2026, 11, 12, 3)).act, false);
});

test("pool dibangun dari secret plural", () => {
  const pool = buildPool({ GEMINI_KEYS: "a,b", GROQ_KEYS: '["c"]', AI: {} });
  assert.deepEqual(pool.map(p => p.id), ["gemini#0", "gemini#1", "groq#0", "workersai#0"]);
});

test("extractMedia: voice, foto terbesar, dokumen gambar/audio, caption", () => {
  const vn = extractMedia({ voice: { file_id: "v1", mime_type: "audio/ogg; codecs=opus", file_size: 10, duration: 3 } });
  assert.deepEqual([vn.kind, vn.mimeType, vn.duration], ["voice", "audio/ogg", 3]);
  const foto = extractMedia({ caption: "lihat ini", photo: [
    { file_id: "kecil", file_size: 100 }, { file_id: "besar", file_size: 900 }] });
  assert.deepEqual([foto.kind, foto.fileId, foto.mimeType, foto.caption],
    ["photo", "besar", "image/jpeg", "lihat ini"]);
  assert.equal(extractMedia({ document: { file_id: "d1", mime_type: "image/png" } }).kind, "photo");
  assert.equal(extractMedia({ document: { file_id: "d2", mime_type: "audio/mpeg" } }).kind, "audio");
  assert.equal(extractMedia({ document: { file_id: "d3", mime_type: "application/pdf" } }), null);
  assert.equal(extractMedia({ sticker: { file_id: "s1" } }), null);
  assert.equal(extractMedia({ text: "halo" }), null);
});

test("composeMediaEvent: caption tetap kata-katanya, gagal itu jujur", () => {
  const ok = composeMediaEvent({ kind: "photo", caption: "gimana menurutmu",
    perception: "DESKRIPSI: kucing oren tidur" });
  assert.match(ok, /caption kata-katanya sendiri: "gimana menurutmu"/);
  assert.match(ok, /kucing oren/);
  const gagal = composeMediaEvent({ kind: "voice", failure: "gemini media 500" });
  assert.match(gagal, /jujur/);
  assert.match(gagal, /Jangan berpura-pura/);
});

test("bytesToBase64 chunked tidak overflow dan roundtrip", () => {
  const bytes = new Uint8Array(200000).map((_, i) => i % 251);
  const back = Uint8Array.from(atob(bytesToBase64(bytes)), (c) => c.charCodeAt(0));
  assert.deepEqual(back, bytes);
});

test("perceiveMedia: Gemini sukses, lalu fallback Groq Whisper untuk VN", async () => {
  const env = { TELEGRAM_BOT_TOKEN: "t", GEMINI_KEYS: "g1,g2", GROQ_KEYS: "q1" };
  const media = { kind: "voice", fileId: "v1", mimeType: "audio/ogg", fileSize: 4 };
  const realFetch = globalThis.fetch;
  const jsonRes = (obj, ok = true, status = 200) =>
    ({ ok, status, headers: new Headers(), json: async () => obj,
       arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer });
  try {
    let geminiCalls = 0;
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.includes("/getFile")) return jsonRes({ ok: true, result: { file_path: "voice/f.oga", file_size: 4 } });
      if (u.includes("/file/bot")) return jsonRes({});
      if (u.includes("generativelanguage")) {
        geminiCalls++;
        if (geminiCalls === 1) return jsonRes({}, false, 429); // key pertama limit
        return jsonRes({ candidates: [{ content: { parts: [{ text: "TRANSKRIP: halo dira\nNADA: lembut" }] } }] });
      }
      throw new Error("url tak terduga");
    };
    const seen = await perceiveMedia(env, media);
    assert.equal(seen.ok, true);
    assert.equal(seen.via, "gemini");
    assert.match(seen.text, /halo dira/);
    assert.equal(geminiCalls, 2); // failover antar key

    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.includes("/getFile")) return jsonRes({ ok: true, result: { file_path: "voice/f.oga", file_size: 4 } });
      if (u.includes("/file/bot")) return jsonRes({});
      if (u.includes("generativelanguage")) return jsonRes({}, false, 500);
      if (u.includes("api.groq.com")) return jsonRes({ text: "aku kangen kamu" });
      throw new Error("url tak terduga");
    };
    const fallback = await perceiveMedia(env, media);
    assert.equal(fallback.via, "groq-whisper");
    assert.match(fallback.text, /aku kangen kamu/);

    const fotoGagal = await perceiveMedia(env,
      { kind: "photo", fileId: "p1", mimeType: "image/jpeg", fileSize: 4 });
    assert.equal(fotoGagal.ok, false); // gambar tidak punya fallback Whisper

    const besar = await perceiveMedia(env, { ...media, fileSize: 99 * 1024 * 1024 });
    assert.equal(besar.ok, false);
    assert.match(besar.failure, /terlalu besar/);
  } finally { globalThis.fetch = realFetch; }
});

test("tubuh fisik dan profil kedekatan mengikuti tahap", () => {
  assert.match(SOUL.body, /payudara/);
  assert.match(SOUL.body, /vagina/);
  const s = defaultState();
  assert.ok(s.body.hunger >= 0 && s.location.together === false);
  assert.match(physicalProfile({ stage_index: 0 }).depth, /jaga jarak/);
  assert.match(physicalProfile({ stage_index: 8 }).depth, /suami-istri/);
  s.body.hunger = 0.2; decayEmotions(s, Date.now() + 5 * 3600000);
  assert.ok(s.body.hunger > 0.2); // lapar bertambah seiring waktu
});

test("lokasi satu realitas: bersama = fisik, berjauhan = telegram", () => {
  const s = defaultState();
  assert.equal(interactionContext(s), "telegram");
  applyLocationUpdate(s, { together: true, place: "klinik Dira" });
  assert.equal(interactionContext(s), "fisik");
  assert.equal(s.location.dira_place, "klinik Dira");
  assert.equal(s.location.user_place, "klinik Dira");
  applyLocationUpdate(s, { together: false, user_place: "rumahnya" });
  assert.equal(interactionContext(s), "telegram");
  applyLocationUpdate(s, { together: "ya" }); // bukan boolean: diabaikan
  assert.equal(s.location.together, false);
});

test("user model: validasi kategori, intim hanya tahap lanjut", () => {
  const u = { aspect: "Rutinitas Begadang!", category: "rutinitas",
              conclusion: "tipe yang begadang", evidence: "sering chat tengah malam" };
  assert.equal(validateUserModelUpdate(u, 1).aspect, "rutinitas_begadang");
  assert.equal(validateUserModelUpdate({ ...u, category: "ngawur" }, 1), null);
  assert.equal(validateUserModelUpdate({ ...u, category: "intim" }, 2), null);
  assert.ok(validateUserModelUpdate({ ...u, category: "intim" }, 6));
  assert.equal(validateUserModelUpdate({ aspect: "x" }, 6), null);
});

test("user model: keyakinan naik pelan, turun saat bertentangan, koreksi menang", () => {
  const upd = validateUserModelUpdate({ aspect: "suka_pedas", category: "selera",
    conclusion: "suka makanan pedas", evidence: "tiga kali cerita sambal" }, 1);
  const day1 = Date.parse("2026-12-13T03:00:00Z");
  let m = mergeUserModel(null, upd, day1);
  assert.equal(m.confidence, 0.35);
  m = mergeUserModel(m, upd, day1 + 3600000); // hari sama: bukti tidak naik
  assert.equal(m.evidence_count, 1);
  assert.equal(m.confidence, 0.35);
  m = mergeUserModel(m, upd, day1 + 86400000); // hari berikutnya: naik
  assert.ok(m.confidence > 0.35 && m.confidence < 0.5);
  assert.equal(m.evidence_count, 2);
  const contra = { ...upd, direction: "contradict", source: "correction",
                   conclusion: "sebenarnya tidak tahan pedas" };
  m = mergeUserModel(m, contra, day1 + 2 * 86400000);
  assert.ok(m.confidence < 0.2);
  assert.equal(m.conclusion, "sebenarnya tidak tahan pedas");
});

test("formatUserModel dibatasi dan command baru terdaftar", () => {
  const rows = Array.from({ length: 30 }, (_, i) =>
    ({ category: "sifat", conclusion: `kesimpulan nomor ${i} yang cukup panjang`, confidence: 0.5 }));
  const out = formatUserModel(rows);
  assert.ok(out.length <= 1200);
  assert.ok(out.split("\n").length <= 12);
  const cmds = TELEGRAM_COMMANDS.map((c) => c.command);
  assert.ok(cmds.includes("lokasi") && cmds.includes("tentangku"));
});

test("fakta dasar: hanya eksplisit/koreksi, tebakan dan kekosongan ditolak", () => {
  assert.deepEqual(validateUserFact({ key: "nama", value: "Aron", source: "explicit" }),
    { key: "nama", value: "Aron", source: "explicit" });
  assert.equal(validateUserFact({ key: "name", value: "Aron", source: "correction" }).key, "nama");
  assert.equal(validateUserFact({ key: "nama", value: "Aron", source: "observed" }), null);
  assert.equal(validateUserFact({ key: "nama", value: "tidak tahu", source: "explicit" }), null);
  assert.equal(validateUserFact({ key: "nama", value: "", source: "explicit" }), null);
  const out = formatUserFacts([{ key: "pekerjaan", value: "guru" }, { key: "nama", value: "Aron" }]);
  assert.ok(out.indexOf("nama") < out.indexOf("pekerjaan")); // nama selalu di atas
  assert.ok(formatUserFacts([{ key: "nama", value: "x".repeat(500) }]).length <= 400);
});

test("koreksi ingatan: validasi, tampilan pelurusan, skor diturunkan", () => {
  assert.equal(validateMemoryCorrection({ correction: "dia bercanda, bukan marah" }), null);
  assert.equal(validateMemoryCorrection({ memory_id: 3, correction: "  " }), null);
  assert.deepEqual(validateMemoryCorrection({ memory_id: 3, correction: "dia bercanda" }),
    { memory_id: 3, match: null, correction: "dia bercanda" });
  assert.ok(validateMemoryCorrection({ match: "emoji", correction: "dia iseng" }));
  const m = { id: 3, event: "dia marah soal emoji", triggers: "[]", meaning: "dia tersinggung",
              intensity: 0.8, importance: 0.8, valence: -0.5, resolved: 0, created_at: Date.now() };
  const fixed = applyMemoryCorrection(m, "dia cuma bercanda soal emoji, bukan marah");
  assert.equal(memoryDisplay(fixed), "dia cuma bercanda soal emoji, bukan marah");
  assert.equal(memoryDisplay(m), m.event);
  assert.ok(scoreMemory(fixed, ["emoji"]) < scoreMemory(m, ["emoji"]));
});

test("soulBlockLite lebih ramping dari soulBlock dan memuat fakta", () => {
  const s = defaultState();
  const lite = soulBlockLite(s, "- nama: Aron");
  assert.ok(lite.length < soulBlock(s).length * 0.75, `${lite.length} vs ${soulBlock(s).length}`);
  assert.match(lite, /nama: Aron/);
  assert.match(soulBlockLite(s), /belum tahu/); // nama kosong tidak dikarang
  assert.ok(TELEGRAM_COMMANDS.map((c) => c.command).includes("fakta"));
});

test("mood diturunkan dari emosi aktif", () => {
  assert.equal(deriveMood({}), 0);
  assert.ok(deriveMood({ joy: 0.8, affection: 0.5 }) > 0.3);
  assert.ok(deriveMood({ sadness: 0.8, anger: 0.5 }) < -0.3);
  const s = defaultState(); s.mood = 0.99;
  applyEmotionShift(s, { sadness: 0.3 });
  assert.ok(s.mood < 0, "mood mengikuti emosi, bukan nilai lama");
  const d = decayEmotions(s, Date.now() + 3600000);
  assert.equal(d.mood, deriveMood(d.emotions));
});

test("idempotensi: hash dan job id stabil untuk job yang sama", () => {
  assert.equal(stableHash("halo"), stableHash("halo"));
  assert.notEqual(stableHash("halo"), stableHash("halo!"));
  assert.equal(jobIdFor("pesan", "balasan", 123), jobIdFor("pesan", "balasan", 123));
  assert.notEqual(jobIdFor("pesan", "balasan", 123), jobIdFor("pesan", "balasan", 124));
});

test("jadwal berulang dari sekarang, bukan due lama", () => {
  const now = 1_800_000_000_000;
  assert.equal(nextRecurrenceDue({ recurrence: "daily", due_at: now - 3 * 86400000 }, now), now + 86400000);
  assert.equal(nextRecurrenceDue({ recurrence: "weekly", due_at: now - 999 }, now), now + 7 * 86400000);
  assert.equal(nextRecurrenceDue({ recurrence: "once", due_at: now - 999 }, now), null);
});

test("delay balasan: maks 10 menit jam berapa pun, termasuk jam tenang", () => {
  const noon = Date.parse("2026-12-13T05:00:00Z"); // 12.00 Jakarta
  assert.ok(computeDelayMinutes({ energy: 0.2 }, noon) > computeDelayMinutes({ energy: 0.9 }, noon));
  const night = Date.parse("2026-12-13T17:00:00Z"); // 00.00 Jakarta
  assert.ok(computeDelayMinutes({ energy: 0.2 }, night) <= 10);
  assert.ok(computeDelayMinutes({ energy: 0.9 }, night) <= 10);
  // Sapaan diri tetap ditunda sampai pagi.
  assert.ok(nextQuietEnd(night) > night + 6 * 3600000);
});

test("anggaran bicara: maks 3 bubble, maks 1 pertanyaan, duplikat dibuang", () => {
  assert.deepEqual(trimBubbles(["satu", "dua", "tiga", "empat"]), ["satu", "dua", "tiga"]);
  const out = trimBubbles(["udah makan belum?", "tidur jam berapa?", "tidur jam berapa?", "oke"]);
  assert.equal(out.filter((b) => b.includes("?")).length, 1);
  assert.deepEqual(splitBubbles("a\n\nb\n\nc\n\nd"), ["a", "b", "c"]);
});

test("larangan topik: deteksi, simpan 24 jam, rem inisiatif dan ceramah", () => {
  assert.equal(detectTopicBan("please jangan bahas jam tidur"), "tidur");
  assert.equal(detectTopicBan("jangan bahas soal makan lagi ya"), "makan");
  assert.equal(detectTopicBan("jangan bikin aku risih"), "kesehatan");
  assert.equal(detectTopicBan("halo, apa kabar"), null);
  const s = defaultState();
  const now = Date.parse("2026-12-13T05:00:00Z");
  addTopicBan(s, "tidur", now);
  assert.equal(topicIsBanned("semalam begadang lagi ya", s, now + 3600000), true);
  assert.equal(topicIsBanned("semalam begadang lagi ya", s, now + 25 * 3600000), false);
  const init = { initiative: { type: "follow_up_question", strength: 0.9, content: "tidur jam berapa semalam?" },
                 appraisal: {}, speaker: {} };
  assert.equal(gateInitiative(init, s, now + 3600000).act, false);
  s.last_health_nag_at = now;
  assert.equal(healthNagAllowed(s, now + 3600000), false);
  assert.equal(healthNagAllowed(s, now + 5 * 3600000), true);
  assert.equal(healthNagAllowed(s, now + 3600000, true), true); // Aron membuka sendiri
});

test("aspect kanonik menggabung duplikat semantik", () => {
  assert.equal(canonicalAspect("gaya_bicara_mengalihkan"), "gaya_bicara_iseng");
  assert.equal(canonicalAspect("rutinitas_makan_malam"), "rutinitas_makan");
  assert.equal(canonicalAspect("kesehatan_makan"), "rutinitas_makan");
  assert.equal(canonicalAspect("kesehatan_tidur"), "kesehatan_tidur");
  assert.equal(canonicalAspect("kesehatan_jangka_panjang"), "kesehatan_tidur");
  assert.equal(scheduleTheme("follow_up", "Remind user to rest after work"), "tidur");
  assert.equal(scheduleTheme("follow_up", "Cek apakah Aron benar-benar tidur"), "tidur");
});

test("webSearch failover Tavily 432 ke xKiro gratis, error tercatat", async () => {
  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push(String(url));
    if (String(url).includes("tavily")) return { ok: false, status: 432, json: async () => ({}) };
    assert.equal(JSON.parse(init.body).allow_wallet_charge, false);
    assert.equal(JSON.parse(init.body).model, "xkiro/web-search");
    return { ok: true, status: 200, json: async () => ({ results: [
      { title: "Berita", url: "https://example.com", snippet: "isi" }] }) };
  };
  const r = await webSearch({ TAVILY_API_KEY: "t1", XKIRO_API_KEY: "x1" }, "berita hari ini", fakeFetch);
  assert.equal(r.provider, "xkiro");
  assert.equal(r.results[0].title, "Berita");
  assert.deepEqual(r.errors, ["tavily 432"]);
  const gagal = await webSearch({ TAVILY_API_KEY: "t1" }, "berita", fakeFetch);
  assert.match(gagal.error, /tavily 432/);
});
