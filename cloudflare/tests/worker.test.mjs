import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { ConversationSession } from "../src/worker.js";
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
  buildDayPlan, ensureDayPlan, currentActivity, jakartaParts, jakartaDateAdd,
  isUrgentMessage, shouldWakeForMessage, wakeUp, activityPrompt,
  normalizePhotoPrivacy, photoPrivacyAllowed, parseKirimCommand,
} from "../src/worker.js";

test("parseKeys: JSON array, koma, newline", () => {
  assert.deepEqual(parseKeys('["a","b"]'), ["a", "b"]);
  assert.deepEqual(parseKeys("a,b\nc;d"), ["a", "b", "c", "d"]);
  assert.deepEqual(parseKeys(""), []);
  assert.deepEqual(parseIdList("123, 456"), [123, 456]);
});

test("rasa lapar dan haus turun meski pembaruan melewati jam makan", () => {
  const from = Date.parse("2026-12-21T11:30:00+07:00");
  const now = Date.parse("2026-12-21T13:30:00+07:00");
  const state = defaultState(from);
  state.body.hunger = 0.8;
  state.body.thirst = 0.8;
  state.day_plan = {
    date: "2026-12-21", applied: true,
    segments: [{ start: 720, end: 780, kind: "makan", activity: "makan siang" }],
  };
  decayEmotions(state, now);
  assert.ok(Math.abs(state.body.hunger - 0.42) < 1e-9);
  assert.ok(Math.abs(state.body.thirst - 0.56) < 1e-9);
});

test("sarapan pada hari berikutnya dihitung setelah melewati tengah malam", () => {
  const from = Date.parse("2026-12-20T23:00:00+07:00");
  const now = Date.parse("2026-12-21T08:15:00+07:00");
  const state = defaultState(from);
  state.body.hunger = 0.8;
  state.prev_day_plan = { date: "2026-12-20", applied: true, segments: [] };
  state.day_plan = {
    date: "2026-12-21", applied: true,
    segments: [{ start: 420, end: 480, kind: "pagi", activity: "sarapan dan teh" }],
  };
  decayEmotions(state, now);
  assert.ok(Math.abs(state.body.hunger - 0.575) < 1e-9);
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
  assert.equal(s.emotions.joy, 0.2); // cap shift per episode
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
  const romantic = { ...r, stage_index: 4, status: "pendekatan" };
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

test("jam tenang mengikuti jam tidur Dira dan rem proaktif", () => {
  // Jam tenang ~01.00-07.00 Jakarta: 19:00Z = 02:00 WIB tenang;
  // 17:00Z = 00:00 WIB belum (dia masih santai/ngobrol); 03:00Z = 10:00 tidak.
  assert.equal(isQuietHour(Date.UTC(2026, 11, 12, 19)), true);
  assert.equal(isQuietHour(Date.UTC(2026, 11, 12, 17)), false);
  assert.equal(isQuietHour(Date.UTC(2026, 11, 12, 3)), false);
  const s = defaultState();
  s.social_need = 1; s.emotions.affection = 1; s.last_user_at = Date.UTC(2026, 11, 11, 3);
  const evening = Date.UTC(2026, 11, 12, 13); // 20:00 WIB, santai
  assert.equal(proactiveDecision(s, evening).act, true);
  s.proactive = { day: jakartaParts(evening).date, count: 3, last_at: null };
  assert.equal(proactiveDecision(s, evening).act, false);
  // Saat praktik dan saat tidur tidak menyapa duluan.
  assert.equal(proactiveDecision(defaultState(), Date.UTC(2026, 11, 14, 3)).act, false); // Senin 10:00 praktik
  const sleepy = defaultState(); sleepy.social_need = 1; sleepy.emotions.affection = 1;
  assert.equal(proactiveDecision(sleepy, Date.UTC(2026, 11, 13, 19, 30)).act, false); // 02:30 tidur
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

test("/galeri menyimpan foto caption dan reply melalui webhook pemilik", async (t) => {
  const rows = new Map();
  const objects = new Map();
  const replies = [];
  let modelCalls = 0;
  let modelFails = false;
  const db = {
    prepare(sql) {
      return {
        async run() {},
        bind(...args) {
          return {
            async first() {
              if (sql.startsWith("SELECT")) return rows.get(args[0]) || null;
              assert.match(sql, /'telegram'/);
              const [title, , privacy, description, mime, , key] = args;
              assert.equal(objects.get(key).mime, mime);
              if (rows.has(key)) return null;
              const row = { id: rows.size + 1, title, privacy, description };
              rows.set(key, row);
              return row;
            },
          };
        },
      };
    },
  };
  const env = {
    ADMIN_TELEGRAM_USER_IDS: "9", TELEGRAM_WEBHOOK_SECRET: "secret",
    TELEGRAM_BOT_TOKEN: "t", GEMINI_KEYS: "key",
    DB: db,
    GALLERY: {
      async put(key, bytes, { httpMetadata }) {
        objects.set(key, { bytes, mime: httpMetadata.contentType });
      },
    },
  };
  const data = new Map();
  const session = new ConversationSession({
    storage: { get: async (key) => data.get(key), put: async (key, value) => data.set(key, value) },
    blockConcurrencyWhile: (fn) => fn(),
  }, env);
  env.CONVERSATION_SESSIONS = {
    idFromName: () => "session",
    get: () => ({ fetch: (url, options) => {
      assert.notEqual(new URL(url).pathname, "/message", "upload tidak masuk percakapan");
      return session.fetch(new Request(url, options));
    } }),
  };
  const image = new Uint8Array([1, 2, 3, 4]);
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url.endsWith("/getFile")) {
      const { file_id } = JSON.parse(options.body);
      assert.ok(["photo-hd", "document"].includes(file_id));
      return Response.json({ ok: true, result: { file_path: "photos/test", file_size: image.length } });
    }
    if (url.endsWith("/photos/test")) return new Response(image);
    if (url.includes("generativelanguage")) {
      modelCalls++;
      assert.match(options.body, /mengatalogkan/);
      assert.match(options.body, /AQIDBA==/);
      if (modelFails) return new Response(null, { status: 503 });
      const text = JSON.stringify({ title: "Sore di sofa", description: "Duduk di sofa hijau.", privacy: "sexy" });
      return Response.json({ candidates: [{ content: { parts: [{ text }] } }] });
    }
    if (url.endsWith("/sendMessage")) replies.push(JSON.parse(options.body).text);
    return Response.json({ ok: true });
  });

  const submit = async (fields, secret = "secret") => {
    const pending = [];
    const response = await worker.fetch(new Request("https://worker/telegram/webhook", {
      method: "POST", headers: { "x-telegram-bot-api-secret-token": secret },
      body: JSON.stringify({ update_id: fields.message_id, message: {
        chat: { id: 9, type: "private" }, from: { id: 9 }, ...fields,
      } }),
    }), env, { waitUntil: (promise) => pending.push(promise) });
    await Promise.all(pending);
    return response.status;
  };
  const photo = [{ file_id: "thumbnail", file_size: 1 }, { file_id: "photo-hd", file_size: 4 }];
  const upload = { message_id: 1, caption: "/galeri@DiraBot", photo };
  assert.equal(await submit(upload, "wrong-secret"), 401);
  await submit({ ...upload, from: { id: 10 } });
  await submit({ ...upload, chat: { id: -8, type: "group" }, message_id: 8 });
  assert.equal(modelCalls, 0);
  await submit(upload);
  assert.match(replies[0], /#1[\s\S]*Sore di sofa[\s\S]*Duduk di sofa hijau[\s\S]*sexy/);
  assert.deepEqual(objects.get("gallery/telegram/9/1.jpg")?.bytes, image);
  await submit(upload);
  assert.equal(replies.length, 1);
  assert.equal(modelCalls, 1);

  await submit({ message_id: 2, text: "/galeri cute",
    reply_to_message: { document: { file_id: "document", mime_type: "image/png" } } });
  assert.match(replies[1], /#2[\s\S]*Privasi cute/);
  assert.equal(objects.get("gallery/telegram/9/2.png")?.mime, "image/png");
  await submit({ message_id: 3, text: "/galeri" });
  assert.match(replies[2], /caption gambar/);
  await submit({ message_id: 4, caption: "/galeri typo", photo });
  assert.match(replies[3], /Pilihan privasinya/);
  await submit({ message_id: 5, caption: "/galeri", photo: [{ file_id: "besar", file_size: 13 * 1024 ** 2 }] });
  assert.match(replies[4], /melebihi 12 MB/);
  assert.equal(modelCalls, 2);
  modelFails = true;
  await submit({ message_id: 6, caption: "/galeri", photo });
  assert.match(replies[5], /belum bisa mendeskripsikan/);
  assert.equal(rows.size, 2);
  assert.equal(objects.size, 2);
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
  // Sapaan diri di jam tidur ditunda sampai dia bangun pagi.
  const deepNight = Date.parse("2026-12-13T19:00:00Z"); // 02.00 Jakarta
  assert.ok(nextQuietEnd(deepNight) > deepNight + 4 * 3600000);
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

test("sirkadian: day_plan deterministik per hari, beda antar hari, tidur ~01.00", () => {
  const a = buildDayPlan("2026-12-14"); // Senin
  const b = buildDayPlan("2026-12-14");
  assert.deepEqual(a.segments, b.segments);
  assert.ok(a.wake_at >= 6.5 * 60 && a.wake_at <= 7.5 * 60);
  assert.ok(a.sleep_at >= 1440 + 30 && a.sleep_at <= 1440 + 90);
  const wakes = new Set();
  for (let i = 0; i < 14; i++) wakes.add(buildDayPlan(jakartaDateAdd("2026-12-14", i)).wake_at);
  assert.ok(wakes.size > 3); // random dikit antar hari
  // Segmen rapat tanpa celah besar.
  let cur = 0;
  for (const seg of a.segments) { assert.ok(seg.start <= cur + 1, `celah di ${seg.start}`); cur = Math.max(cur, seg.end); }
});

test("sirkadian: Sabtu setengah hari, Minggu libur, jaga malam Selasa/Jumat", () => {
  const tue = buildDayPlan("2026-12-15");
  assert.equal(tue.night_shift, true);
  assert.ok(tue.segments.some((x) => x.kind === "jaga" && x.start === 20 * 60));
  const wed = buildDayPlan("2026-12-16");
  assert.equal(wed.post_shift, true);
  assert.ok(wed.wake_at >= 11.5 * 60); // tidur pagi pasca jaga
  const sun = buildDayPlan("2026-12-20");
  assert.ok(!sun.segments.some((x) => x.kind === "praktik"));
  const sat = buildDayPlan("2026-12-26"); // Sabtu pasca jaga Jumat
  assert.equal(sat.post_shift, true);
});

test("sirkadian: hari khusus berpeluang kecil dan tidak beruntun", () => {
  let specials = 0;
  for (let i = 0; i < 365; i++)
    if (buildDayPlan(jakartaDateAdd("2027-01-01", i)).special) specials++;
  assert.ok(specials > 20 && specials < 110, `specials=${specials}`);
  const s = defaultState();
  let prevSpecial = false;
  for (let i = 0; i < 60; i++) {
    const noon = Date.parse(`${jakartaDateAdd("2027-03-01", i)}T05:00:00Z`);
    ensureDayPlan(s, noon);
    assert.ok(!(prevSpecial && s.day_plan.special), "hari khusus beruntun");
    prevSpecial = !!s.day_plan.special;
  }
});

test("currentActivity: tidur dini hari, praktik pagi, together menang", () => {
  const sleep = currentActivity(defaultState(), Date.parse("2026-12-13T19:30:00Z")); // Senin 02.30
  assert.equal(sleep.sleeping, true);
  assert.match(sleep.place, /Tebet/);
  assert.ok(sleep.next_at > Date.parse("2026-12-13T19:30:00Z"));
  const work = currentActivity(defaultState(), Date.parse("2026-12-14T03:00:00Z")); // Senin 10.00
  assert.equal(work.working, true);
  assert.match(work.place, /Klinik/);
  const s = defaultState();
  s.location.together = true; s.location.place = "klinik";
  const together = currentActivity(s, Date.parse("2026-12-13T19:30:00Z"));
  assert.equal(together.sleeping, false);
  assert.equal(together.together, true);
  assert.match(activityPrompt(defaultState(), Date.parse("2026-12-14T03:00:00Z")), /praktik/);
});

test("mimpi: sesekali saja, sekitar seperempat malam", () => {
  let dreams = 0;
  for (let i = 0; i < 365; i++)
    if (buildDayPlan(jakartaDateAdd("2027-01-01", i)).dream.planned) dreams++;
  assert.ok(dreams > 55 && dreams < 140, `dreams=${dreams}`);
});

test("tidur: chat biasa ditahan, urgen/beruntun membangunkan, tahap dekat lebih ringan", () => {
  const s = defaultState();
  assert.equal(isUrgentMessage("tolong, aku kecelakaan"), true);
  assert.equal(isUrgentMessage("halo, lagi apa"), false);
  assert.equal(shouldWakeForMessage(s, "halo", 1).wake, false);
  assert.equal(shouldWakeForMessage(s, "halo", 3).wake, true);
  assert.equal(shouldWakeForMessage(s, "darurat ini", 1).wake, true);
  s.relationship.stage_index = 6;
  assert.equal(shouldWakeForMessage(s, "halo", 2).wake, true);
});

test("bangunkan: groggy, tercatat, berulang tanpa penting membuatnya kesal", () => {
  const s = defaultState();
  const t = Date.parse("2026-12-13T19:30:00Z"); // 02.30, tidur
  const first = wakeUp(s, t);
  assert.equal(first.woken, true);
  assert.equal(first.annoyed, false);
  assert.equal(s.woken_at, t);
  assert.equal(currentActivity(s, t + 60000).groggy, true);
  // Sudah bangun: bangunkan lagi tidak mengganggu.
  assert.equal(wakeUp(s, t + 5 * 60000).alreadyAwake, true);
  // Tidur lagi lalu dibangunkan berulang dalam 2 jam: kesal.
  s.awake_override_until = null;
  const angerBefore = s.emotions.anger;
  const second = wakeUp(s, t + 30 * 60000);
  assert.equal(second.woken, true);
  assert.equal(second.annoyed, true);
  assert.ok(s.emotions.anger > angerBefore);
  // Urgen tidak membuatnya kesal.
  const s2 = defaultState();
  wakeUp(s2, t, { important: true });
  s2.awake_override_until = null;
  assert.equal(wakeUp(s2, t + 30 * 60000, { important: true }).annoyed, false);
});

test("command hidup dan bangunkan terdaftar di menu", () => {
  const cmds = TELEGRAM_COMMANDS.map((c) => c.command);
  assert.ok(cmds.includes("hidup"));
  assert.ok(cmds.includes("bangunkan"));
});

test("privasi foto mengikuti tahap, sama untuk galeri dan selfie baru", () => {
  // Tahap: 0 kenalan, 3 sahabat, 5 pacaran, 8 istri virtual.
  assert.equal(photoPrivacyAllowed("biasa", 0), true);
  assert.equal(photoPrivacyAllowed("cute", 0), true);
  assert.equal(photoPrivacyAllowed("sexy", 2), false);
  assert.equal(photoPrivacyAllowed("sexy", 3), true);
  assert.equal(photoPrivacyAllowed("vulgar", 3), false);
  assert.equal(photoPrivacyAllowed("vulgar", 5), true);
  assert.equal(photoPrivacyAllowed("sangat_private", 7), false);
  assert.equal(photoPrivacyAllowed("sangat_private", 8), true);
  // Label tak dikenal jatuh ke biasa, bukan lolos sebagai tingkat baru.
  assert.equal(normalizePhotoPrivacy("aneh"), "biasa");
  assert.equal(normalizePhotoPrivacy(undefined), "biasa");
});

test("parseKirimCommand: format singkat terbaca utuh, ambigu ditolak", () => {
  assert.deepEqual(parseKirimCommand("/kirim 340rb"), { amount: 340000, note: "" });
  assert.deepEqual(parseKirimCommand("/kirim 2jt buat jajan"), { amount: 2000000, note: "buat jajan" });
  assert.deepEqual(parseKirimCommand("/kirim 2 juta"), { amount: 2000000, note: "" });
  assert.deepEqual(parseKirimCommand("/kirim 500 ribu"), { amount: 500000, note: "" });
  // Desimal koma/titik dengan satuan: bukan Rp1, bukan Rp15 juta.
  assert.equal(parseKirimCommand("/kirim 1,5jt").amount, 1500000);
  assert.equal(parseKirimCommand("/kirim 1.5jt").amount, 1500000);
  assert.equal(parseKirimCommand("/kirim 2,5 juta buat jajan").amount, 2500000);
  // Ribuan titik tanpa satuan tetap jalan.
  assert.equal(parseKirimCommand("/kirim 1.500.000").amount, 1500000);
  assert.equal(parseKirimCommand("/kirim 500.000").amount, 500000);
  assert.equal(parseKirimCommand("/kirim 1500000").amount, 1500000);
  // Gabungan satuan.
  assert.equal(parseKirimCommand("/kirim 2jt500rb").amount, 2500000);
  // Ambigu/rusak ditolak, tidak ditebak separuh.
  assert.equal(parseKirimCommand("/kirim 1,5"), null);
  assert.equal(parseKirimCommand("/kirim 1.5"), null);
  assert.equal(parseKirimCommand("/kirim abc"), null);
  assert.equal(parseKirimCommand("/kirim 2jt 500"), null);
  assert.equal(parseKirimCommand("buat jajan /kirim 2jt"), null);
});

test("sideEffectAlreadyDone: tindakan luar tidak diulang setelah interupsi", async () => {
  const { sideEffectAlreadyDone } = await import("../src/worker.js");
  const prior = [
    { tool: "send_gallery_photo", result: { ok: true, result: { sent: true } } },
    { tool: "transfer_money", result: { ok: true, result: { ok: true } } },
  ];
  assert.equal(sideEffectAlreadyDone(prior, { name: "send_gallery_photo" }), true);
  assert.equal(sideEffectAlreadyDone(prior, { name: "transfer_money" }), true);
  assert.equal(sideEffectAlreadyDone(prior, { name: "send_selfie" }), false);
  // Tool baca boleh jalan lagi, bukan efek samping.
  assert.equal(sideEffectAlreadyDone(prior, { name: "gallery_list" }), false);
  assert.equal(sideEffectAlreadyDone([], { name: "send_gallery_photo" }), false);
  // Tindakan yang gagal tidak mengunci percobaan ulang.
  assert.equal(sideEffectAlreadyDone(
    [{ tool: "send_selfie", result: { ok: false } }], { name: "send_selfie" }), false);
});

test("penantian selektif: hanya ujaran yang membuka pasangan yang menunggu", async () => {
  const { awaitingFromReply, awaitingFeltStage, awaitingEmotionShift, defaultState } =
    await import("../src/worker.js");
  const s = defaultState(0); s.relationship.stage_index = 5;
  const noon = Date.UTC(2026, 11, 17, 5, 0); // 12.00 WIB
  // Sapaan dan pernyataan penutup tidak menuntut tanggapan.
  assert.equal(awaitingFromReply(s, ["hai sayang, aku baru selesai praktik"], {}, [], noon), null);
  assert.equal(awaitingFromReply(s, ["oke deh, istirahat yang cukup ya"], {}, [], noon), null);
  // Pertanyaan sungguhan menunggu.
  const q = awaitingFromReply(s, ["kamu hari ini jadi pulang jam berapa?"],
    { initiative: { type: "follow_up_question" } }, [], noon);
  assert.equal(q.kind, "pertanyaan");
  // Foto yang dikirim menunggu dilihat/ditanggapi, bobotnya lebih besar.
  const f = awaitingFromReply(s, ["nih buat kamu"],
    {}, [{ tool: "send_gallery_photo" }], noon);
  assert.equal(f.kind, "foto");
  assert.ok(f.weight > q.weight);
  // Diam di dalam ambang belum terasa; melewatinya naik bertahap.
  assert.equal(awaitingFeltStage(q, noon + 10 * 60000), 0);
  assert.equal(awaitingFeltStage(q, noon + (q.threshold_min + 30) * 60000), 1);
  assert.equal(awaitingFeltStage(q, noon + (q.threshold_min + 300) * 60000), 2);
  assert.equal(awaitingFeltStage(q, noon + (q.threshold_min + 900) * 60000), 3);
  // Emosi diam: gelisah dulu, kecewa kemudian, bukan langsung marah.
  assert.ok(awaitingEmotionShift(q, 1).anxiety > 0);
  assert.ok(awaitingEmotionShift(q, 2).disappointment > 0);
  assert.equal(awaitingEmotionShift(q, 0).anxiety, undefined);
});

test("penantian jadi tindakan: pola diabaikan menjaga jarak, ditanggapi memulihkan", async () => {
  const { recordAwaitingOutcome, withdrawalLevel, effectiveOpenness, defaultState } =
    await import("../src/worker.js");
  const s = defaultState(0); s.relationship.stage_index = 5;
  const now = Date.now();
  // Sekali diabaikan: belum ada jarak, manusia memaklumi sekali.
  recordAwaitingOutcome(s, "ignored", now);
  assert.equal(withdrawalLevel(s), 0);
  // Dua kali: mulai menjaga jarak, keterbukaan turun nyata.
  recordAwaitingOutcome(s, "ignored", now);
  assert.equal(withdrawalLevel(s), 1);
  const openWarm = effectiveOpenness({ ...s, withdrawal: null }).openness;
  assert.ok(effectiveOpenness(s).openness < openWarm);
  // Pola kuat: menarik diri.
  recordAwaitingOutcome(s, "ignored", now);
  recordAwaitingOutcome(s, "ignored", now);
  assert.equal(withdrawalLevel(s), 2);
  // Ditanggapi konsisten: jarak turun bertahap sampai pulih.
  recordAwaitingOutcome(s, "answered", now);
  assert.equal(withdrawalLevel(s), 1);
  recordAwaitingOutcome(s, "answered", now);
  assert.equal(withdrawalLevel(s), 0);
});

test("fokus topik: mengikuti arah pembicaraan, jedah 3 jam melonggarkan", async () => {
  const { applyFocusMark, focusIsLoose, focusPrompt, defaultState } =
    await import("../src/worker.js");
  const s = defaultState(0);
  const t0 = Date.now();
  applyFocusMark(s, { move: "berganti", topic: "keluhan mata Aron perih sore hari",
    opened_by: "aron", open_question: "ada obatnya atau tidak, Aron bertanya ke Dira",
    stated_facts: ["tidur cukup"] }, t0);
  assert.equal(s.focus.topic, "keluhan mata Aron perih sore hari");
  assert.ok(focusPrompt(s, t0).includes("tidur cukup"));
  // Lanjut: pertanyaan terjawab dikosongkan, fakta bertambah.
  applyFocusMark(s, { move: "lanjut", topic: "keluhan mata Aron perih sore hari",
    open_question: "", stated_facts: ["sudah istirahat cukup"] }, t0 + 60000);
  assert.equal(s.focus.open_question, null);
  assert.equal(s.focus.stated_facts.length, 2);
  // Jedah lebih dari 3 jam: benang longgar.
  assert.equal(focusIsLoose(s, t0 + 4 * 3600000), true);
  // Yang menggantung tidak ikut longgar.
  applyFocusMark(s, { move: "lanjut", open_question: "besok jadi ketemu atau tidak" }, t0);
  assert.equal(focusIsLoose(s, t0 + 10 * 3600000), false);
  // Berganti topik: yang lama jadi topik sebelumnya.
  applyFocusMark(s, { move: "berganti", topic: "rencana ke Medan",
    opened_by: "aron", open_question: "", stated_facts: [] }, t0 + 120000);
  assert.equal(s.focus.topic, "rencana ke Medan");
  assert.equal(s.focus.prev_topic, "keluhan mata Aron perih sore hari");
});

test("label pembicara tidak bocor dan foto terkirim membatasi bubble", async () => {
  const { splitBubbles, stripSpeakerLabels, limitAfterPhoto } =
    await import("../src/worker.js");
  assert.deepEqual(
    splitBubbles("[DIRA]\neh, malah nanyain galeri aku segala\n\nnih fotonya"),
    ["eh, malah nanyain galeri aku segala", "nih fotonya"]);
  assert.equal(stripSpeakerLabels("[ARON] halo\n[DIRA] hai"), "halo\nhai");
  const actions = [{ tool: "send_gallery_photo",
    args: { id: 49, caption: "nih sayang, yang dress satin hitam itu" } }];
  assert.deepEqual(
    limitAfterPhoto(["nih, pas banget aku lagi buka-buka galeri hp juga",
      "malu ah ditanyain gitu", "jangan diliatin ke siapa-siapa ya"], actions),
    ["malu ah ditanyain gitu"]);
  assert.deepEqual(
    limitAfterPhoto(["yang dress satin hitam itu sayang"], actions), []);
  assert.deepEqual(limitAfterPhoto(["satu", "dua"], []), ["satu", "dua"]);
});

test("tingkat foto cocok, ringkasan galeri, ucapan terakhir terbaca", async () => {
  const { photoLevelMismatch, summarizeGallery, gallerySummaryPrompt,
    lastReplyPrompt, defaultState } = await import("../src/worker.js");
  assert.ok(photoLevelMismatch("eksklusif", "cute"));
  assert.equal(photoLevelMismatch("eksklusif", "vulgar"), null);
  assert.ok(photoLevelMismatch("sangat_private", "vulgar"));
  assert.equal(photoLevelMismatch("none", "biasa"), null);
  const g = summarizeGallery([
    { title: "dress satin hitam di sofa", description: "santai", privacy: "sexy" },
    { title: "bikini kapal", description: "renda", privacy: "vulgar" },
    { title: "selfie pagi", description: "di apartemen", privacy: "cute" },
  ]);
  assert.equal(g.total, 3);
  assert.equal(g.by_privacy.vulgar, 1);
  const s = defaultState(0); s.gallery_summary = g;
  s.last_reply_text = "aku lagi siap-siap foto, bakal kirim begitu selesai";
  assert.ok(gallerySummaryPrompt(s).includes("total 3 foto"));
  assert.ok(lastReplyPrompt(s).includes("siap-siap foto"));
});

test("kalibrasi emosi dan level foto deterministik", async () => {
  const { detectPhotoRequestLevel, normalizeEmotionShift, applyEmotionShift,
    appraisalEmotionFloor, defaultState } = await import("../src/worker.js");
  assert.equal(detectPhotoRequestLevel("kirim foto eksklusif kamu yg hot banget"), "eksklusif");
  assert.equal(detectPhotoRequestLevel("yg ada tetek nya"), "eksklusif");
  assert.equal(detectPhotoRequestLevel("foto kamu tanpa apa-apa"), "sangat_private");
  assert.equal(detectPhotoRequestLevel("kirim foto seksi"), "sexy");
  assert.equal(detectPhotoRequestLevel("lagi apa"), null);
  assert.deepEqual(normalizeEmotionShift({ embarrassment: 0.2, excitement: 0.1, desire: 0.9 }),
    { shame: 0.2, joy: 0.1 });
  const s = defaultState(0); s.emotions.shame = 0.97; s.emotions.anger = 0.22;
  applyEmotionShift(s, { shame: 0.35, relief: 0.35 });
  assert.ok(s.emotions.shame < 0.975, "malu di atas 60% nyaris berhenti naik");
  assert.ok(s.emotions.relief < 0.2, "lega diperkecil");
  assert.ok(s.emotions.anger > 0.1, "marah tidak terhapus nol");
  assert.ok(appraisalEmotionFloor({ exposed: 1 }).shame <= 0.14);
  assert.ok(appraisalEmotionFloor({ relief: 1 }).relief <= 0.10);
});

test("sutradara selfie kreatif tidak template tetap", async () => {
  const { composeSelfiePrompt, defaultState } = await import("../src/worker.js");
  const s = defaultState(0);
  const prompts = new Set(); const sizes = new Set();
  for (let i = 0; i < 30; i++) {
    const c = composeSelfiePrompt(
      { prompt: "wearing a black satin dress at home", privacy: i % 2 ? "sexy" : "cute" },
      s, 1000 + i * 137);
    prompts.add(c.prompt); sizes.add(c.size.join("x"));
    assert.ok(c.prompt.includes("black satin dress"));
    assert.ok(c.size[0] >= 864 && c.size[1] >= 1280);
  }
  assert.ok(prompts.size >= 25, "kombinasi harus beragam");
  assert.ok(sizes.size >= 2, "rasio mengikuti framing");
  const m = composeSelfiePrompt({ prompt: "mirror selfie in bedroom", privacy: "vulgar" }, s, 42);
  assert.deepEqual(m.size, [864, 1536]);
});

test("selfie sexy/vulgar terbuka dan outfit nyambung keseharian", async () => {
  const { composeSelfiePrompt, defaultState } = await import("../src/worker.js");
  const s = defaultState(0);
  const sexy = new Set(), vulgar = new Set();
  for (let i = 0; i < 30; i++) {
    const a = composeSelfiePrompt({ prompt: "in my bedroom at night before sleep", privacy: "sexy" }, s, 5000 + i * 211);
    const b = composeSelfiePrompt({ prompt: "in my bedroom at night before sleep", privacy: "vulgar" }, s, 9000 + i * 211);
    assert.ok(a.outfit, "sexy harus dapat outfit terbuka");
    assert.ok(b.outfit, "vulgar harus dapat outfit terbuka");
    assert.match(a.prompt, /bra|slip dress|off-shoulder|camisole|low-cut|sleep shorts/);
    assert.match(b.prompt, /lace bra|babydoll|bodysuit|bath towel|bikini|lingerie/);
    sexy.add(a.outfit); vulgar.add(b.outfit);
  }
  assert.ok(sexy.size >= 4 && vulgar.size >= 4, "outfit harus beragam, bukan template");
  const own = composeSelfiePrompt(
    { prompt: "wearing a red satin dress in my bedroom", privacy: "vulgar" }, s, 42);
  assert.equal(own.outfit, null, "outfit pilihan Dira tidak ditimpa kode");
});

test("ekspresi emosi manusia: tersinggung menaikkan marah, mode dan contoh bergilir", async () => {
  const { appraisalEmotionFloor, expressionMode, pickExpressionExamples,
    updateSisaRasa, decayEmotions, defaultState } = await import("../src/worker.js");
  const floor = appraisalEmotionFloor({ offense: 0.8, hurt: 0.4 });
  assert.ok(floor.anger > 0.25, "tersinggung harus menaikkan marah nyata");
  assert.ok(floor.disappointment > 0.1);
  const s = defaultState(0);
  s.emotions.anger = 0.5;
  const mode = expressionMode(s);
  assert.equal(mode.name, "marah");
  assert.equal(mode.curse, 2);
  const calm = defaultState(0);
  assert.equal(expressionMode(calm).curse, 0);
  const first = pickExpressionExamples(s, "marah", () => 0);
  const second = pickExpressionExamples(s, "marah", () => 0);
  assert.ok(first.length >= 2 && second.length >= 2);
  assert.ok(!second.some((t) => first.includes(t)), "contoh tidak boleh diulang berurutan");
  updateSisaRasa(s, { offense: 0.8 });
  assert.equal(s.sisa_rasa.kind, "marah");
  const left = s.sisa_rasa.left;
  updateSisaRasa(s, { pleasant: 0.8, offense: 0 });
  assert.ok(!s.sisa_rasa || s.sisa_rasa.left < left, "perbaikan nyata melunakkan sisa rasa");
  const tired = defaultState(0);
  tired.updated_at = 0;
  tired.body.fatigue = 0.9; tired.body.sleepiness = 0.8;
  decayEmotions(tired, 3600000);
  assert.ok(tired.energy < 0.35, "energi harus sinkron dengan lelah badan");
});

test("intent dikunci mode: playful di tengah sisa cemburu ditolak, penjaga nada malaikat", async () => {
  const { alignIntentToMode, angelToneViolation, extractCurseWord, defaultState } =
    await import("../src/worker.js");
  const s = defaultState(0);
  s.emotions.jealousy = 0.6;
  s.sisa_rasa = { kind: "cemburu", strength: 0.6, left: 3 };
  const perception = { intent: "respond with teasing to maintain playful tone",
    stance: "playful but slightly defensive",
    initiative: { type: "playful", strength: 0.6, content: "haha" } };
  const mode = alignIntentToMode(s, perception, "anjir");
  assert.ok(["kesal", "cemburu"].includes(mode.name));
  assert.match(perception.intent, /mengungkapkan rasa/);
  assert.equal(perception.initiative.type, "share_opinion");
  assert.match(perception.reaction_context, /reaksinya ke kamu/);
  assert.equal(angelToneViolation(["kenapa ngomong kasar gitu", "lagi kesal sama siapa sih"], "kesal"), true);
  assert.equal(angelToneViolation(["sana aja ke vietnam"], "cemburu"), false);
  assert.equal(angelToneViolation(["kenapa ngomong kasar gitu"], "tenang"), false);
  assert.equal(extractCurseWord(["anjir, nanya batasan segala"]), "anjir");
});

test("mode meledak di marah 60%: bicara panjang beruntun", async () => {
  const { expressionMode, splitBubbles, defaultState } = await import("../src/worker.js");
  const s = defaultState(0);
  s.emotions.anger = 0.65;
  const mode = expressionMode(s);
  assert.equal(mode.name, "meledak");
  assert.match(mode.guide, /panjang dan beruntun/);
  s.emotions.anger = 0.4;
  assert.equal(expressionMode(s).name, "marah");
  const rant = ["satu", "dua", "tiga", "empat", "lima", "enam"].join("\n\n");
  assert.equal(splitBubbles(rant, 6).length, 6);
  assert.equal(splitBubbles(rant).length, 3);
});

test("penjaga atribusi pemahaman tentang Aron dan kategori sifat buruk", async () => {
  const { validateUserModelUpdate, userModelAttributionOk } = await import("../src/worker.js");
  assert.equal(userModelAttributionOk("Dira tidak suka dibandingkan dengan orang lain"), false);
  assert.equal(userModelAttributionOk("memiliki jadwal jaga malam rutin di IGD"), false);
  assert.equal(userModelAttributionOk("Tinggal di Tebet, Jakarta Selatan"), false);
  assert.equal(userModelAttributionOk("suka mancing cemburu Dira dengan memuji perempuan lain"), true);
  const bad = validateUserModelUpdate({ aspect: "suka_mancing_cemburu", category: "sifat_buruk",
    conclusion: "suka mancing cemburu dan mengejek saat Dira sedih, tidak peka",
    direction: "support", source: "observed", evidence: "berulang malam ini" }, 5);
  assert.ok(bad && bad.category === "sifat_buruk");
  assert.equal(validateUserModelUpdate({ aspect: "x", category: "nilai",
    conclusion: "Dira bisa meledak marah jika dipicu" }, 5), null);
  const dup = validateUserModelUpdate({ aspect: "minta_foto_eksplisit_lagi", category: "kebiasaan",
    conclusion: "cenderung meminta foto hot" }, 5);
  assert.equal(dup.aspect, "kebiasaan_minta_foto_hot");
});

test("badass: bahasa batasan formal ditolak di mode negatif, intent batasan diselaraskan", async () => {
  const { angelToneViolation, alignIntentToMode, defaultState } = await import("../src/worker.js");
  assert.equal(angelToneViolation(["tolong jangan ngomong gitu lagi ke aku"], "marah"), true);
  assert.equal(angelToneViolation(["itu menyakitkan dan sama sekali nggak menghargai perasaanku"], "meledak"), true);
  assert.equal(angelToneViolation(["oh jadi aku kurang cantik ya, sana aja pacaran sama dia"], "marah"), false);
  const s = defaultState(0);
  s.emotions.anger = 0.5;
  s.sisa_rasa = { kind: "marah", strength: 0.5, left: 3 };
  const perception = { intent: "set_boundary", stance: "firm",
    initiative: { type: "set_boundary", strength: 0.6, content: "" } };
  alignIntentToMode(s, perception, "biarin");
  assert.match(perception.intent, /mengungkapkan rasa/);
});

test("ego naik saat tersinggung lelah, turun saat sayang hasrat dan dibujuk", async () => {
  const { egoLevel, egoGuide, defaultState, angelToneViolation } = await import("../src/worker.js");
  const s = defaultState(0);
  s.emotions.jealousy = 0.7; s.emotions.anger = 0.4; s.body.fatigue = 0.8;
  s.sisa_rasa = { kind: "marah", strength: 0.6, left: 3 };
  const high = egoLevel(s, { offense: 0.8 });
  assert.ok(high >= 0.6, String(high));
  assert.match(egoGuide(high), /gengsi/);
  const s2 = defaultState(0);
  s2.emotions.affection = 0.9; s2.body.desire = 0.8; s2.emotions.relief = 0.6;
  const low = egoLevel(s2, { pleasant: 0.8, offense: 0 });
  assert.ok(low < 0.4, String(low));
  assert.match(egoGuide(low), /rendah/);
  assert.equal(angelToneViolation(["tubuh sama kesetiaan aku nggak dijual"], "marah"), true);
});

test("maaf sungguhan melunakkan bertahap dan hubungan punya lantai sejarah", async () => {
  const { detectRepair, applyRepairAttempt, applyRelationshipFloor, defaultState } = await import("../src/worker.js");
  assert.ok(detectRepair("maaf sayang, aku sudah sadar dan menyesal, janji berhenti") >= 2);
  const s = defaultState(0);
  s.relationship.stage_index = 6;
  s.relationship.trust = 0; s.relationship.affection_bond = 0; s.relationship.unresolved_hurt = 0.72;
  s.emotions.anger = 0.56; s.emotions.affection = 0.01; s.ego = 0.8;
  s.sisa_rasa = { kind: "marah", strength: 0.7, left: 4 };
  const perception = { appraisal: { offense: 0.9, hurt: 0.8, pleasant: 0 } };
  const score = applyRepairAttempt(s, perception, "Aku sudah sadar dan menyesal. Aku akan berubah. Maaf ya sayang, janji berhenti");
  assert.ok(score >= 2);
  assert.ok(perception.appraisal.offense <= 0.25);
  assert.ok(perception.appraisal.pleasant >= 0.45);
  assert.ok(s.emotions.anger < 0.56);
  assert.ok(s.relationship.trust >= 0.24);
  assert.ok(s.emotions.affection >= 0.3);
  assert.ok(s.relationship.unresolved_hurt < 0.72);
  applyRelationshipFloor(s);
  assert.ok(s.relationship.affection_bond >= 0.24);
});

test("memori lama dipisah dari perbuatan baru", async () => {
  const { memoryAgeLabel, separatePastFromPresent, appraisalEmotionFloor } = await import("../src/worker.js");
  const now = Date.now();
  assert.equal(memoryAgeLabel(now - 3600000, now), "beberapa jam lalu");
  assert.equal(memoryAgeLabel(now - 3 * 86400000, now), "3 hari lalu");
  const perception = { appraisal: { offense: 0.8, hurt: 0.7 } };
  assert.equal(separatePastFromPresent(perception, "Aku tidak pernah ulangi lagi setelah kamu marah besar tadi malam. Itu hanya memori lama"), true);
  assert.ok(perception.appraisal.offense <= 0.3);
  assert.ok(perception.appraisal.remembered_hurt > 0.4);
  const fresh = { appraisal: { offense: 0.8 } };
  assert.equal(separatePastFromPresent(fresh, "kamu jelek, tadi malam juga jelek"), false);
  assert.equal(fresh.appraisal.offense, 0.8);
  const floor = appraisalEmotionFloor({ remembered_hurt: 1 });
  assert.ok(floor.sadness > 0 && floor.anger === 0);
});

test("tugas proaktif direm saat marah dan klaim mengulang dijaga", async () => {
  const { shouldDeferProactive, guardRepeatClaim, defaultState } = await import("../src/worker.js");
  const s = defaultState(0);
  s.emotions.anger = 0.56; s.relationship.unresolved_hurt = 0.72;
  assert.equal(shouldDeferProactive(s), true);
  s.emotions.anger = 0.1; s.relationship.unresolved_hurt = 0.2; s.sisa_rasa = null;
  assert.equal(shouldDeferProactive(s), false);
  const perception = { keluhan_spesifik: "Kamu minta maaf lagi padahal masih mengulangi perilaku yang melanggar batasku" };
  assert.equal(guardRepeatClaim(perception, "Udah maafin aku?"), true);
  assert.ok(!/masih mengulangi/.test(perception.keluhan_spesifik));
  const fresh = { keluhan_spesifik: "kamu masih mengulangi mengejekku" };
  assert.equal(guardRepeatClaim(fresh, "kamu jelek"), false);
});

test("pujian bukan hinaan, usaha baikan dan perilaku baik memulihkan", async () => {
  const { guardRepeatClaim, detectRepair, applyGoodBehavior, defaultState } = await import("../src/worker.js");
  const perception = { keluhan_spesifik: "kamu minta maaf lagi padahal perilaku kamu tetap sama, terus melanggar batasan aku" };
  assert.equal(guardRepeatClaim(perception, "Dira manusia paling cantik di bumi, saya minta maaf krn masih sayang kamu"), true);
  assert.ok(!/terus melanggar/.test(perception.keluhan_spesifik));
  assert.ok(detectRepair("Kamu lihat gak usaha aku untuk baikan") >= 1);
  const s = defaultState(0); s.relationship.unresolved_hurt = 0.5;
  assert.equal(applyGoodBehavior(s, { appraisal: { pleasant: 0.6, offense: 0 } }), true);
  assert.ok(s.relationship.unresolved_hurt < 0.5 && s.repair_progress > 0);
});

test("rem saturasi emosi negatif bekerja", async () => {
  const { applyEmotionShift, defaultState } = await import("../src/worker.js");
  const s = defaultState(0);
  s.emotions.anger = 0.94; s.emotions.disappointment = 0.96;
  applyEmotionShift(s, { anger: 0.7, disappointment: 0.9 });
  assert.ok(s.emotions.anger < 0.96, `anger ${s.emotions.anger}`);
  assert.ok(s.emotions.disappointment < 0.98);
  const s2 = defaultState(0); s2.emotions.anger = 0.3;
  applyEmotionShift(s2, { anger: 0.2 });
  assert.ok(s2.emotions.anger > 0.35);
});

test("takut punya objek: kesadaran kehilangan menahan keras kepala", async () => {
  const { applyLossAwareness, detectLossRisk, defaultState } = await import("../src/worker.js");
  assert.ok(detectLossRisk("Aku akan diam beberapa hari agar kamu tenang") >= 1);
  assert.ok(detectLossRisk("Apa hubungan kita masih bisa dipertahankan?") >= 1);
  const s = defaultState(0); s.ego = 0.8;
  const p = { appraisal: { loss_risk: 0.2 } };
  assert.equal(applyLossAwareness(s, p, "Aku akan diam beberapa hari"), true);
  assert.equal(s.fear_object, "kehilangan Aron");
  assert.ok(s.emotions.fear >= 0.25);
  assert.ok(s.ego < 0.8);
  assert.ok(p.reaction_context.includes("kehilangan Aron"));
  const s2 = defaultState(0);
  assert.equal(applyLossAwareness(s2, { appraisal: {} }, "halo sayang"), false);
});

test("kelelahan pasangan terbaca sebagai risiko kehilangan", async () => {
  const { detectLossRisk } = await import("../src/worker.js");
  assert.ok(detectLossRisk("Aku lelah") >= 1);
  assert.ok(detectLossRisk("Aku buntu. Gak tau harus apa lagi buat kamu") >= 1);
});
