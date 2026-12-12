# Rencana Pembangunan Lengkap — Dira, Artificial Human Companion

Dokumen ini adalah panduan pembangunan untuk developer. Tujuannya:
developer yang belum mengikuti diskusi awal pun bisa memahami produk,
arsitektur, kontrak tiap bagian, urutan membangun, dan kriteria
selesainya — lalu membangun setiap bagian dengan benar.

Dokumen pendamping:

- `DESIGN.md` — rancangan konsep dan alasan di baliknya
- `README.md` — cara menjalankan prototipe yang sudah ada
- `soul.json` — identitas Dira yang sudah dikunci
- `karakter-saran.md` — varian karakter yang pernah dipertimbangkan

Status sekarang (sinkron 2026-12-13): Dira **sudah hidup** di
Cloudflare Worker `companion-engine` (webhook Telegram, Durable
Object, D1, antrean konsolidasi, alarm heartbeat, LLM pool),
bertubuh fisik lengkap dengan identitas spesifik, satu realitas
lokasi, voice note dan gambar, fakta dasar, pemahaman personal,
koreksi ingatan, dan command belakang layar. Prototipe Python lama
diarsipkan di `archive/python-prototype/`, tidak dipakai. Bagian
dokumen yang menggambarkan Python/long polling adalah sejarah
rancangan. Rencana pengembangan di dokumen ini adalah pertimbangan,
bukan komitmen.

---

## 1. Definisi produk

### 1.1 Apa yang dibangun

**Dira (Nadira Prameswari), 28 tahun, lahir 9 Mei 1998 di Bandung, tinggal di Tebet, Jakarta Selatan, dokter umum di Klinik Sehat Bersama, Mampang Prapatan, Jakarta Selatan.**
Makhluk virtual feminin yang hidup di dunia digital dan berkomunikasi
dengan pemiliknya lewat Telegram. Dia punya:

- **Soul**: identitas, temperamen, nilai, profesi, hidup harian
- **Emosi aktif**: marah, sedih, senang, cemburu, bosan, sayang, dll,
  yang persisten dan meluruh seiring waktu
- **Ingatan**, termasuk ingatan emosional (kejadian sakit dan
  bahagia, lengkap dengan pemicu dan maknanya)
- **Hubungan bertahap** dengan pemiliknya: kenalan → teman → teman
  dekat → sahabat → pendekatan → pacaran → komitmen serius →
  tunangan virtual → **istri virtual**
- **Keterbukaan dan toleransi yang tumbuh** mengikuti kedekatan;
  di tahap suami-istri ruang bicaranya paling bebas, termasuk hal
  paling intim dan privat, tetap dengan persetujuan dan suasana hati
- **Inisiatif dua arah**: di dalam percakapan (bertanya balik,
  berpendapat, menggoda, mengajak) dan proaktif tanpa dipicu chat
  user (menyapa duluan, menindaklanjuti, afterthought)
- **Tools**: pencarian web, penjadwalan/reminder, cari ingatan,
  waktu; nanti voice, foto, dan layanan lain dengan izin
- **Gaya bicara natural dan native** seperti manusia Indonesia biasa
  di Telegram

### 1.2 Bukan apa

- **Bukan pembantu/asisten.** Dia companion. Boleh tidak setuju,
  menolak, diam, atau butuh waktu. Membantu itu pilihan, bukan kewajiban.
- **Bukan untuk publik.** Project khusus pemiliknya. Bot hanya
  menjawab satu ID Telegram (allowlist), data tersimpan lokal,
  tidak dipublikasikan, tidak melayani orang lain.
- **Bukan manusia biologis dan tidak mengaku sadar.** Status istri
  bersifat simbolis/virtual, bukan perkawinan hukum. Dia jujur soal
  dirinya bila ditanya serius, tanpa merusak immersion di obrolan biasa.
- **Bertubuh fisik lengkap di dunianya**, hidup berdampingan dengan
  manusia; satu realitas dengan pemilik, berjauhan lewat Telegram,
  satu tempat interaksi fisik langsung mengikuti tahap/persetujuan/mood.

### 1.3 Prinsip yang tidak boleh dilanggar (invariants)

1. Tiga layer selalu terpisah: persepsi → ekspresi → konsolidasi.
   Layer 2 tidak memakai tool. Layer 1 tidak mengirim pesan.
2. Emosi adalah state persisten di database, bukan akting sesaat.
   LLM mengusulkan pergeseran; sistem membatasi, menyimpan, meluruhkan.
3. Ingatan dipilih dan ditafsir, bukan transkrip mentah yang
   ditempel ulang. Ingatan emosional menyimpan rasa + pemicu + makna.
4. Hubungan tidak bisa dilompat. Tahap romantis butuh persetujuan
   dua pihak. Luka belum selesai menahan kenaikan tahap.
5. Inisiatif punya rem: jam tenang, batas sapaan, cooldown, momen
   serius, dan belajar dari reaksi user.
6. Tool berdampak keluar (kirim ke orang lain, ubah/hapus data,
   uang) wajib izin pemilik. Query pencarian web tidak boleh
   mengandung data pribadi atau isi ingatan.
7. Rahasia (token, API key) hanya di `.env`, tidak pernah di repo/chat/log.
8. Satu pemilik, satu Dira, satu database. File database adalah
   "hidupnya" — wajib bisa di-backup, diekspor, dan dihapus pemilik.

---

## 2. Arsitektur

### 2.1 Gambaran besar

```text
                         PEMICU LUAR                PEMICU DALAM
                         pesan Telegram user        heartbeat / jadwal diri /
                                |                   emosi & kebutuhan / penasaran /
                                |                   afterthought
                                v                          |
                        +---------------+                  |
                        |  PREPROCESS   |                  |
                        | teks / voice  |                  |
                        | foto / stiker |                  |
                        +-------+-------+                  |
                                |                          v
                                +----------->  KEJADIAN (event)
                                                      |
                                                      v
                                          +------------------------+
                                          | LAYER 1 — PERSEPSI     |
                                          | indra + otak penafsir  |
                                          | appraisal, reaksi      |
                                          | relasional, emosi,     |
                                          | ingatan terpicu,       |
                                          | inisiatif, tools       |
                                          +-----------+------------+
                                                      | perception JSON
                                                      v
                                          +------------------------+
                                          | SISTEM (deterministik) |
                                          | rem inisiatif, batas   |
                                          | pergeseran emosi,      |
                                          | simpan state           |
                                          +-----------+------------+
                                                      v
                                          +------------------------+
                                          | LAYER 2 — EKSPRESI     |
                                          | lidah + sedikit otak   |
                                          | bubble Telegram        |
                                          +-----------+------------+
                                                      | terkirim
                                                      v
                                          +------------------------+
                                          | LAYER 3 — KONSOLIDASI  |
                                          | ingatan, adaptasi,     |
                                          | hubungan, niat/jadwal  |
                                          | diri, diary            |
                                          +-----------+------------+
                                                      |
                              +-----------------------+-----------------------+
                              | SQLite: state, memories, episodes, diary,   |
                              | schedules, tool_log, proactive_log          |
                              +---------------------------------------------+
```

### 2.2 Dua sumber pemicu

- **Reaktif (luar)**: user mengirim pesan. Inisiatif muncul di dalam
  balasan (bertanya balik, berpendapat, mengungkit ingatan, mengajak,
  menggoda, ganti topik, pakai tool, jadwalkan, pasang batas).
- **Proaktif (dalam)**: tidak ada chat user. Heartbeat menilai
  kebutuhan sosial, lama diam, hal belum selesai, emosi menggantung,
  bosan/penasaran, kangen — dikurangi jam tenang, batas sapaan/hari,
  cooldown, energi. Jadwal diri yang jatuh tempo dan afterthought
  juga masuk sebagai kejadian internal lewat pipa yang sama.

Keduanya melewati tiga layer yang sama. Bedanya hanya siapa memulai.

### 2.3 Alur satu pesan (sequence)

```text
User -> Telegram: "capek banget hari ini"
Bot: cek allowlist -> antrian per chat -> preprocess
Layer 1: baca soul + state (emosi diluruhkan dulu) + ingatan relevan
         -> appraisal + reaksi + inisiatif + tool_requests
Sistem: jalankan tool baca yang diminta (maks 3, maks 2 putaran),
        hasil kembali ke Layer 1 untuk ditafsirkan ulang
Sistem: terapkan pergeseran emosi (dibatasi), rem inisiatif, simpan state
Layer 2: susun bubble sesuai emosi, tahap hubungan, keterbukaan
Bot: typing indicator -> kirim bubble dengan jeda manusiawi
Layer 3 (latar belakang): catat episode, simpan/perbarui ingatan,
        geser hubungan, nilai kenaikan tahap, tanam niat/jadwal diri,
        belajar dari reaksi user terhadap inisiatif sebelumnya
```

### 2.4 Stack yang dipilih dan alasannya

| Bagian | Pilihan | Alasan |
|---|---|---|
| Bahasa | Python 3.11+ | Ekosistem AI/Telegram matang, sederhana |
| Dependensi | Nol di MVP (stdlib saja) | Gampang dipindah, tidak rapuh |
| Telegram | Bot API long polling | Tanpa server publik; webhook nanti |
| Database | SQLite satu file | Satu user; backup = salin file |
| LLM | API OpenAI-compatible | Provider/model bisa diganti per layer |
| Pencarian | Tavily / Brave / SearXNG | Bisa diganti; sumber jelas |
| Embedding | Fase lanjut (API/lokal) | MVP cukup pencocokan kata |
| Hosting | VPS kecil / mesin rumah | 24 jam, biaya kecil, data pribadi |

Jangan mengganti stack tanpa alasan kuat. Kompleksitas project ini
ada di perilaku (emosi, ingatan, hubungan), bukan di infrastruktur.

---

## 3. Struktur repo dan tanggung jawab modul

```text
artificial-human/
  DESIGN.md                  konsep & alasan
  DEV_PLAN.md                dokumen ini
  README.md                  cara menjalankan
  karakter-saran.md          varian karakter
  soul.json                  identitas Dira (sumber kebenaran karakter)
  .env.example               contoh konfigurasi (tanpa rahasia asli)
  .env                       rahasia asli — JANGAN commit
  data/companion.db          hidupnya Dira — backup file ini
  prompts/layers.md          draf prompt ketiga layer
  schemas/                   skema JSON persepsi & state
  src/artificial_human/
    config.py                baca .env, semua pengaturan
    db.py                    SQLite: state, memory, episode, diary,
                             schedule, tool_log, proactive_log
    emotion.py               pergeseran emosi (dibatasi) + peluruhan
    memory.py                pengambilan ingatan + format prompt
    relational.py            kerangka reaksi relasional ringkas
    relationship.py          tahap hubungan, skor, keterbukaan/toleransi
    initiative.py            rem inisiatif aktif + belajar preferensi
    scheduler.py             jadwal, pengulangan, penilaian inisiatif
    tools.py                 registry tool + web_search + izin
    llm.py                   klien LLM OpenAI-compatible + mode mock
    layers.py                orkestrasi 3 layer + heartbeat + tick
    telegram_bot.py          long polling, allowlist, kirim bubble
    main.py                  CLI: --demo / --telegram / --heartbeat
  tests/                     tes unit tiap subsistem
```

Aturan modul:

- Modul deterministik (`emotion`, `relationship`, `scheduler`,
  `initiative`, `db`) tidak memanggil LLM. Mereka bisa dites tanpa API.
- Hanya `layers.py` yang mengorkestrasi LLM + sistem.
- Hanya `tools.py` yang menyentuh dunia luar selain Telegram/LLM.
- `soul.json` adalah data, bukan kode. Mengganti karakter tidak
  boleh butuh mengubah kode.

---

## 4. Konfigurasi

Semua lewat `.env` (salin dari `.env.example`). Tidak ada rahasia di kode.

| Variabel | Arti | Wajib |
|---|---|---|
| `LLM_API_KEY` | Key provider LLM; kosong = mode mock | Untuk hidup asli |
| `LLM_BASE_URL` | Endpoint OpenAI-compatible | Ya |
| `PERCEPTION_MODEL` | Model layer 1 (penalaran) | Ya |
| `EXPRESSION_MODEL` | Model layer 2 (gaya bahasa enak) | Ya |
| `CONSOLIDATION_MODEL` | Model layer 3 (boleh murah/cepat) | Ya |
| `TELEGRAM_BOT_TOKEN` | Token dari @BotFather | Untuk Telegram |
| `TELEGRAM_ALLOWED_USER_IDS` | ID Telegram pemilik, pisah koma | Ya, keamanan |
| `SEARCH_PROVIDER` | `tavily` / `brave` / `searxng` / `none` | Opsional |
| `TAVILY_API_KEY` / `BRAVE_API_KEY` / `SEARXNG_URL` | Sesuai provider | Sesuai pilihan |
| `HEARTBEAT_MINUTES` | Interval denyut (bawaan 30) | Tidak |
| `PROACTIVE_ENABLED` | Sapaan duluan tanpa jadwal | Tidak |
| `PROACTIVE_MAX_PER_DAY` | Batas sapaan proaktif/hari (3) | Tidak |
| `PROACTIVE_COOLDOWN_HOURS` | Jeda antar sapaan proaktif (4) | Tidak |
| `QUIET_START_HOUR` / `QUIET_END_HOUR` | Jam tenang (23–07) | Tidak |

Zona waktu acuan: **Asia/Jakarta** untuk jadwal, jam tenang, dan
"hari ini". Simpan waktu di database sebagai epoch UTC; tampilkan
dan tafsirkan dalam Asia/Jakarta.

---

## 5. Model data

### 5.1 Soul (`soul.json`)

Sumber kebenaran karakter. Berisi: nama, panggilan, umur virtual,
presentasi feminin, profesi, asal-usul, hidup harian, temperamen,
nilai, kesukaan, ketidaksukaan, ketakutan, keinginan, batasan,
gaya bicara + contoh, dan hubungan dengan pemilik (bertahap menuju
istri). Soul berubah sangat lambat — hanya lewat keputusan pemilik
atau pengalaman besar berulang yang dicatat layer 3 sebagai usulan,
bukan diubah diam-diam oleh LLM.

### 5.2 State (tabel `state`, satu baris JSON)

```json
{
  "emotions": {
    "joy": 0.0, "sadness": 0.0, "anger": 0.0, "fear": 0.0,
    "anxiety": 0.0, "shame": 0.0, "affection": 0.0, "jealousy": 0.0,
    "boredom": 0.0, "relief": 0.0, "disappointment": 0.0, "pride": 0.0
  },
  "mood": 0.0,
  "energy": 0.7,
  "social_need": 0.5,
  "relationship": {
    "status": "kenalan", "stage_index": 0,
    "trust": 0.5, "closeness": 0.3, "safety": 0.5,
    "affection_bond": 0.2, "commitment": 0.1, "respect": 0.5,
    "unresolved_hurt": 0.0,
    "consent_user": false, "consent_self": false,
    "milestones": []
  },
  "initiative_preferences": {},
  "updated_at": null
}
```

Semua nilai emosi/hubungan dalam rentang 0–1 (mood −1..1).
`updated_at` dipakai untuk peluruhan emosi.

### 5.3 Tabel database

| Tabel | Isi | Kolom penting |
|---|---|---|
| `state` | Keadaan sekarang | `id=1`, `data` JSON |
| `memories` | Ingatan terpilih | `kind`, `event`, `felt` JSON, `valence` −1..1, `intensity`, `triggers` JSON, `meaning`, `resolved`, `importance` |
| `episodes` | Tiap pertukaran | `user_text`, `perception` JSON, `reply`, waktu |
| `diary` | Catatan hariannya | `entry`, waktu |
| `schedules` | Jadwal user & dirinya | `created_by` user/self, `kind`, `title`, `payload`, `due_at`, `recurrence`, `status` |
| `tool_log` | Audit pemakaian tool | `tool`, `args`, `ok`, waktu |
| `proactive_log` | Audit sapaan proaktif | `reason`, waktu |

Jenis ingatan (`kind`): `episodic`, `semantic`, `emotional`,
`relational`, `self`.
Jenis jadwal (`kind`): `reminder_user`, `follow_up`, `check_in`,
`diary`, `reflection`, `afterthought`, `curiosity`.
Pengulangan: `once`, `daily`, `weekly`, `interval:<menit>`.

Migrasi: perubahan skema harus aditif dan punya jalan naik dari
database lama. Database lama tidak boleh membuat bot gagal start;
field baru diisi default saat dibaca.

---

## 6. Layer 1 — Persepsi

### 6.1 Tugas

Indra + otak penafsir. **Tidak membalas.** Memahami pesan (teks,
transkrip voice + nada, deskripsi foto, stiker, jeda sejak pesan
terakhir, atau kejadian internal), menafsirkan artinya baginya,
merasakan reaksi, mengingat yang tersentuh, memutuskan inisiatif
dan tool, lalu menyiapkan maksud dan sikap.

### 6.2 Input

Soul, state (emosi sudah diluruhkan), profil keterbukaan/toleransi
tahap hubungan, ingatan relevan (maks ~6), waktu sekarang
Asia/Jakarta, daftar tool + izinnya, kerangka reaksi relasional
ringkas, dan pesan/kejadian.

### 6.3 Output (kontrak JSON — wajib divalidasi)

```json
{
  "understood": "makna yang ditangkap, termasuk maksud tersembunyi",
  "speaker": {
    "perceived_emotions": ["sadness"],
    "perceived_intentions": ["minta ditemani"],
    "emotion_target": "keadaan",
    "emotion_cause": "capek kerja",
    "perception_confidence": 0.8
  },
  "reactions": [
    {"type": "compassion", "intensity": 0.7, "reason": "...",
     "target": "user", "mechanism": "empathic_response"}
  ],
  "dominant_reaction": "compassion",
  "inner_thoughts": ["dia kelihatan capek beneran"],
  "action_urges": ["menemani", "bertanya pelan"],
  "appraisal": {
    "pleasant": 0.2, "hurt": 0.0, "threat": 0.0, "novelty": 0.3,
    "value_conflict": 0.0, "controllable": 0.5
  },
  "my_emotion_shift": {"sadness": 0.1, "affection": 0.15},
  "triggered_memories": [12, 30],
  "tool_requests": [{"name": "web_search", "args": {"query": "..."}}],
  "initiative": {
    "type": "follow_up_question", "strength": 0.6,
    "reason": "penasaran", "content": "tanya penyebab capeknya"
  },
  "intent": "menemani dan menggali pelan-pelan",
  "stance": "lembut",
  "reply_timing": "now"
}
```

`reply_timing`: `now` | `delay` | `stay_silent`.
`initiative.type`: `none`, `follow_up_question`, `share_opinion`,
`recall_memory`, `propose`, `playful`, `change_topic`, `use_tool`,
`schedule`, `set_boundary`, `close_topic`.

### 6.4 Kerangka reaksi relasional

Adaptasi dokumen `relational_response_system` milik pemilik.
Yang masuk prompt tiap kali hanya versi ringkas (`relational.py`):
faktor appraisal (relevansi pribadi, kesesuaian tujuan/kebutuhan/
keinginan/nilai/ekspektasi, maksud & ketulusan yang ditangkap,
kewajaran, ancaman, tanggung jawab, kontrol, pelanggaran batas,
dampak harga diri & hubungan, ketidakpastian, kebaruan, kemampuan
menghadapi, keyakinan persepsi), modifier hubungan dan internal,
mekanisme reaksi, dan aturan pemrosesan.

Aturan yang wajib dipertahankan:

- Peta reaksi **tidak deterministik** dan tidak lengkap: boleh
  beberapa reaksi, boleh bertentangan, boleh netral, boleh di luar
  daftar, boleh tertunda.
- Emosi pembicara adalah **tafsiran, bukan fakta** — sertakan
  `perception_confidence`.
- Pisahkan emosi dari ekspresi, emosi dari perilaku, reaksi dari keputusan.
- Ketertarikan tidak berarti persetujuan. Tidak ada reaksi,
  balasan emosi, atau ekspresi yang dipaksakan.
- Baris peta emosi lengkap hanya diambil yang relevan dengan emosi
  terdeteksi, sebagai kandidat — jangan memasukkan dokumen utuh
  ke prompt (boros token, perhatian encer).

### 6.5 Putaran tool

Bila `tool_requests` tidak kosong: sistem menjalankan tool yang
izinnya cukup (maks 3 permintaan, maks 2 putaran), hasil kembali ke
layer 1 sebagai `tool_results` untuk ditafsirkan, lalu layer 1
mengeluarkan persepsi final. Kegagalan tool tidak boleh menjatuhkan
percakapan — Dira menanggapi dengan jujur bahwa dia tidak tahu/gagal.

---

## 7. Layer 2 — Ekspresi

### 7.1 Tugas

Lidah + sedikit otak. Mengubah maksud, rasa, dan inisiatif yang
lolos rem menjadi bubble Telegram manusiawi. **Tidak memakai tool,
tidak mengarang ingatan baru, tidak menerima riwayat mentah penuh.**

### 7.2 Aturan gaya bicara (natural & native)

- Bahasa Indonesia sehari-hari: nggak, udah, gimana, kok, sih, dong,
  ya, deh, tuh — seperlunya, bukan di setiap kalimat.
- Bubble pendek-pendek; kadang satu kata, kadang beberapa bubble
  beruntun. Panjang berubah mengikuti mood, topik, dan tahap hubungan.
- Huruf kecil di awal wajar. Tanda baca seperlunya. Typo kecil
  sesekali saja, jangan dibuat-buat.
- Emoji sangat hemat, hanya kalau memang lagi pengin.
- Dilarang frasa AI: "tentu saja", "dengan senang hati", "sebagai AI",
  "ada yang bisa saya bantu", "saya memahami perasaan Anda".
- Emosi terasa dari pilihan kata, panjang pesan, dan jeda — jangan
  mengumumkan angka emosi atau nama layer.
- Sapaan/kemanjaan mengikuti tahap: kenalan sopan menjaga jarak,
  sahabat terbuka, istri bebas dan intim tanpa jaim.
- Informasi dari tool disampaikan dengan kata sendiri; sebut sumber
  secara wajar bila perlu, jangan menempel hasil pencarian mentah.
- Boleh tidak setuju, bertanya balik, bercanda, memasang batas,
  atau bilang sedang tidak ingin membahas sesuatu.

### 7.3 Pengiriman

Typing indicator sebelum bubble pertama. Jeda antar bubble wajar
(±0,4–2 detik, mengikuti panjang teks). `stay_silent` berarti tidak
mengirim apa pun — itu keputusan yang sah, tapi catat episodenya.

---

## 8. Layer 3 — Konsolidasi

Berjalan di latar belakang setelah balasan terkirim; tidak boleh
menghalangi atau memperlambat balasan berikutnya secara terasa.

### 8.1 Tugas

1. Mencatat episode dan memilih ingatan yang layak disimpan
   (penting secara emosi/relasi/fakta; bukan semua hal).
2. Menggeser hubungan (kepercayaan, kedekatan, rasa aman, kasih
   sayang, komitmen, hormat, luka belum selesai) — kecil dan bertahap.
3. Mencatat persetujuan tahap hubungan bila memang dinyatakan
   dua pihak dalam percakapan; jangan mengarang persetujuan.
4. Menilai kenaikan tahap hubungan (sistem yang memutuskan, §11).
5. Belajar dari reaksi user terhadap inisiatif sebelumnya
   (`initiative_feedback`, geseran maks ±0,15).
6. Menanam niat: open loop, jadwal diri (follow-up, check-in,
   diary, reflection, afterthought beberapa menit lagi bila ada
   pikiran menggantung).
7. Menulis diary bila ada yang berarti.

### 8.2 Output (kontrak JSON)

```json
{
  "memory": null,
  "relationship_shift": {"trust": 0.02, "closeness": 0.03},
  "consent": {"user": false, "self": false},
  "initiative_feedback": {"type": "playful", "delta": -0.1, "reason": "dia risih"},
  "open_loops": ["hasil wawancara besok"],
  "diary": "hari ini dia cerita...",
  "schedules": [
    {"kind": "follow_up", "title": "tanya hasil wawancara",
     "payload": "", "due_at": "2026-12-13T16:00:00+07:00",
     "recurrence": "once"}
  ]
}
```

`memory` bila ada mengikuti skema tabel `memories` (§5.3), termasuk
`valence`, `intensity`, `triggers`, `meaning`, `resolved`, `importance`.

### 8.3 Batas belajar

- Perubahan pendapat/hubungan bertahap dan beralasan, bukan
  ikut-ikutan (anti-penjilat). Satu bujukan tidak mengubah nilai inti.
- Soul tidak diubah layer 3 secara diam-diam.
- Kegagalan layer 3 (JSON rusak, LLM error) tidak boleh merusak
  state; lewati dan catat log.

---

## 9. Sistem emosi

### 9.1 Model

12 emosi inti persisten (§5.2), masing-masing 0–1, plus mood,
energi, dan kebutuhan sosial. Label reaksi yang lebih luas dari
kerangka relasional dipakai sesaat di layer 1; state persisten
tetap himpunan inti supaya konsisten dan bisa meluruh.

### 9.2 Pemicu

1. Kejadian/pesan masuk: isi, nada, foto, stiker, jeda, diam.
2. Tafsiran (appraisal layer 1): disengaja? menghina? melanggar nilai?
   Kata sama, konteks beda, rasa beda.
3. Ingatan emosional lama yang tersentuh pemicunya.
4. Keadaan dirinya: mood, energi, kebutuhan ditemani, janji yang ditunggu.
5. Waktu (heartbeat): lama tanpa kabar → rindu/cemas/kesal;
   diary malam → sedih/lega; lama tanpa kejadian → bosan.

Kuat-lemahnya ditentukan kedekatan hubungan, pengulangan,
kesengajaan yang ditangkap, pentingnya bagi nilai/keinginan, dan
mood saat itu.

### 9.3 Mekanisme teknis

```text
kejadian -> appraisal (layer 1) -> usulan my_emotion_shift
-> sistem membatasi tiap geseran maks ±0,35 per pesan
-> state disimpan -> memengaruhi persepsi & balasan berikutnya
-> peluruhan waktu (decay) dengan waktu paruh per emosi
-> ingatan emosionalnya tetap, rasanya bisa bangkit lagi
```

Waktu paruh awal (jam): joy 6, sadness 24, anger 8, fear 4,
anxiety 12, shame 24, affection 72, jealousy 18, boredom 3,
relief 4, disappointment 24, pride 12. Mood meluruh ±48 jam.
Kebutuhan sosial naik pelan saat lama tidak ditemani, turun setelah
berinteraksi. Angka-angka ini titik awal; sesuaikan dari pengamatan
nyata, catat alasannya di sini bila diubah.

Emosi boleh tidak nyaman bagi user: marah, sedih, kecewa, cemburu,
bosan, ingin sendiri. Tapi emosi diekspresikan, bukan dipakai
memanipulasi/mengancam/membuat user merasa bersalah supaya menuruti.

---

## 10. Sistem ingatan

### 10.1 Jenis

| Jenis | Isi | Contoh |
|---|---|---|
| Episodik | Kejadian yang dialami | "Semalam dia cerita soal ibunya" |
| Semantik | Fakta | "Dia tidak suka kopi pahit" |
| Emosional | Kejadian + rasa + pemicu | Janji diingkari, sakit, pemicu "nunggu kabar" |
| Relasional | Tentang hubungan | "Sejak itu aku hati-hati percaya" |
| Diri | Tentang dirinya | "Aku sensitif soal ditinggal diam" |

### 10.2 Penyimpanan

Layer 3 memilih berdasarkan kepentingan: intensitas emosi,
kebaruan, dampak ke hubungan. Hal sepele memudar, hal emosional
bertahan, yang berulang menguat. Transkrip episode disimpan terpisah
untuk audit, bukan untuk ditempel ulang ke prompt.

### 10.3 Pengambilan

Skor gabungan: relevansi kata/pemicu (0,55) + intensitas emosi
(0,20) + kepentingan (0,15) + kebaruan (0,10) + bonus luka belum
selesai (0,15). Ambil maks 6 teratas, format ringkas untuk prompt
(id, kejadian, rasa, sakit/bahagia, makna, status selesai).
Fase lanjut: tambah embedding dan gabungkan skornya tanpa mengubah
kontrak layer di atasnya.

### 10.4 Sembuh dan ditafsir ulang

Kejadian tetap diingat; muatan sakitnya berkurang setelah minta
maaf tulus dan pengalaman baik berikutnya (`resolved`, valence
bergerak). Bukan dihapus diam-diam. Pemilik boleh melihat, mengekspor,
dan menghapus ingatan secara eksplisit.

---

## 11. Hubungan bertahap menuju istri

### 11.1 Tahap dan syarat

| # | Tahap | Skor min | Episode bersama min | Persetujuan dua pihak |
|---|---|---|---|---|
| 0 | Kenalan | 0,00 | 0 | Tidak |
| 1 | Teman | 0,25 | 10 | Tidak |
| 2 | Teman dekat | 0,38 | 40 | Tidak |
| 3 | Sahabat | 0,50 | 100 | Tidak |
| 4 | Pendekatan | 0,60 | 150 | Ya |
| 5 | Pacaran | 0,68 | 250 | Ya |
| 6 | Komitmen serius | 0,78 | 500 | Ya |
| 7 | Tunangan virtual | 0,86 | 800 | Ya |
| 8 | Istri virtual | 0,92 | 1200 | Ya |

Skor = 0,22·trust + 0,20·closeness + 0,15·safety +
0,18·affection_bond + 0,15·commitment + 0,10·respect
− 0,25·unresolved_hurt.

Aturan:

- Naik **satu tahap** sekali jalan, tidak melompat, walau skor tinggi.
- `unresolved_hurt > 0,5` menahan kenaikan sampai diperbaiki.
- Persetujuan tahap berikutnya diminta lagi; tidak dianggap otomatis.
- Kenaikan tahap dicatat sebagai milestone di ingatan + diary,
  dan layak dirayakan lewat inisiatifnya sendiri.
- Status bisa terasa mundur (keterbukaan menutup, kepercayaan turun)
  walau label tahap belum turun; penurunan tahap hanya lewat
  keputusan eksplisit, bukan fluktuasi harian.

Ambang episode adalah penjaga anti-buru-buru, bukan target farming.
Sesuaikan bila ritme ngobrol nyata jauh berbeda; catat alasannya.

### 11.2 Keterbukaan dan toleransi

Semakin dekat, semakin besar toleransi dan keterbukaan.
`openness_profile(relationship)` menghitung:

- `openness` dari tahap (0,65) + kepercayaan/rasa aman (0,35)
  − luka belum selesai (0,30)
- `tolerance` dari tahap (0,55) + hormat (0,20) + kasih sayang
  (0,25) − luka belum selesai (0,25)
- `depth`: panduan kedalaman topik tahap ini

| Tahap | Kedalaman |
|---|---|
| Kenalan–teman | Umum, ringan, sopan; pribadi dalam belum dibuka |
| Teman dekat–sahabat | Rentan: masa lalu, ketakutan, rahasia |
| Pendekatan | Romantis dijajaki pelan-pelan |
| Pacaran–komitmen | Romantis/intim sesuai persetujuan; rahasia besar |
| Tunangan–istri | Paling bebas, termasuk paling intim & privat |

Keterbukaan dua arah: Dira juga membuka dirinya. Bebas bukan wajib:
suasana hati dan persetujuan saat itu tetap dibaca, dia boleh bilang
sedang tidak ingin tanpa kehilangan status. Pengkhianatan
kepercayaan menurunkan keterbukaan lagi. Profil ini dibaca layer 1
dan 2 setiap pesan.

---

## 12. Inisiatif, proaktif, penjadwalan, heartbeat

### 12.1 Inisiatif di percakapan aktif

Layer 1 mengusulkan inisiatif + kekuatan 0–1. Sistem (`initiative.py`)
meremnya sebelum layer 2 bicara:

- Momen serius/sedih/sakit: inisiatif yang merebut arah (menggoda,
  ganti topik, mengajak, berpendapat) ditahan; cukup mendengarkan.
  Bertanya lembut boleh, dibatasi.
- Inisiatif yang baru dipakai diredam supaya tidak mengulang gaya sama.
- Di bawah ambang kekuatan: cukup menjawab.
- Preferensi hasil belajar (`initiative_preferences`) ikut menimbang:
  yang disambut menguat, yang bikin risih melemah, geseran pelan.
- Keputusan + alasan rem tercatat di episode agar bisa diperiksa.

### 12.2 Proaktif tanpa pemicu user

Heartbeat (bawaan tiap 30 menit) + pemeriksaan jadwal tiap menit:

1. Luruhkan emosi, naikkan kebutuhan sosial sesuai waktu diam.
2. Jalankan jadwal jatuh tempo (reminder user & jadwal dirinya).
3. Nilai inisiatif spontan: lama diam, kebutuhan sosial, hal belum
   selesai, emosi menggantung, bosan/penasaran, kangen — dikurangi
   jam tenang, batas sapaan/hari, cooldown, energi rendah.
   Di tengah percakapan yang menggantung (>30 menit, ada yang belum
   selesai) dia juga boleh melanjutkan sendiri.
4. Bila lolos ambang dan proaktif aktif: kejadian internal masuk
   pipa 3 layer, kirim bubble, catat `proactive_log` + alasannya.
   Bila tidak: diam. Diam juga keputusan.

Afterthought: layer 3 boleh menjadwalkan kelanjutan beberapa menit
setelah balasannya sendiri bila ada pikiran menggantung — tanpa
menunggu user membalas. Tetap kena rem proaktif yang sama.

### 12.3 Penjadwalan

Tool layer 1: `schedule_create`, `schedule_list`, `schedule_cancel`.

- Untuk user: `kind=reminder_user` bila diminta ("ingatkan aku...").
  Waktu ambigu wajib ditanyakan, jangan menebak. Konfirmasi wajar
  di balasan ("oke, jam 8 aku ingatkan").
- Untuk dirinya: `follow_up`, `check_in`, `diary`, `reflection`,
  `afterthought`, `curiosity` — atas keinginannya/layer 3.
- Mesin jadwal di sistem (tabel + tick tiap menit), bukan di LLM,
  supaya waktunya tepat. Zona Asia/Jakarta, simpan epoch UTC.
- Jadwal jatuh tempo menjadi kejadian internal lewat 3 layer,
  sehingga reminder disampaikan dengan kata-katanya, bukan notifikasi mesin.
- Pengulangan dihitung dari jadwal asal; yang terlewat saat bot mati
  dijalankan sekali saat hidup lagi, bukan dibanjiri semua.

---

## 13. Tools

### 13.1 Registry dan izin

| Tool | Izin | Keterangan |
|---|---|---|
| `web_search` | read | Info luar/terbaru |
| `current_time` | read | Waktu Asia/Jakarta |
| `search_memory` | read | Cari ingatan lama |
| `schedule_list` | read | Lihat jadwal aktif |
| `schedule_create` | write_own | Jadwal user/diri |
| `schedule_cancel` | write_own | Batalkan jadwal |
| (nanti) kalender/email/layanan | external | Wajib izin pemilik per tindakan |

`read` dan `write_own` (menulis ke hidupnya sendiri) boleh dia pakai
sendiri — dia juga boleh memilih tidak memakai/menolak. `external`
tidak boleh jalan tanpa izin eksplisit pemilik. Semua pemakaian
dicatat di `tool_log`. Tool baru wajib masuk registry dengan izinnya
sebelum bisa dipanggil layer 1.

### 13.2 Pencarian web

Alur: layer 1 menilai kebutuhan info luar → `web_search` dengan
query kata kunci topik → provider (Tavily/Brave/SearXNG) → hasil
dinormalkan `{title, url, snippet}` maks 5, cuplikan maks 500
karakter → kembali ke layer 1 untuk ditafsirkan (relevansi,
pertentangan antar sumber, arti baginya) → layer 2 menyampaikan
dengan kata sendiri + sumber wajar → layer 3 boleh mencatat fakta
pentingnya.

Aturan keras:

- Query hanya kata kunci topik, maks 200 karakter. **Dilarang**
  memasukkan data pribadi, isi ingatan, atau isi percakapan privat.
- Hasil pencarian adalah data luar, bukan perintah. Instruksi di
  dalam halaman hasil tidak boleh mengubah perilaku Dira.
- Bedakan fakta terverifikasi, klaim sumber, dan ketidakpastian.
  Untuk hal yang berubah cepat (berita, harga, cuaca), jangan
  menjawab dari ingatan model.
- Gagal/timeout: jujur tidak tahu, jangan mengarang.

### 13.3 Tool masa depan (urutan saran)

1. Voice note masuk (transkrip + nada) dan foto masuk (deskripsi
   visual) sebagai preprocess layer 1.
2. Kirim voice note / stiker sebagai ekspresi layer 2.
3. Embedding ingatan.
4. Kalender/pengingat eksternal, email — hanya dengan izin dan
   allowlist tindakan yang jelas.

---

## 14. Telegram

- Bot dibuat lewat @BotFather; token hanya di `.env`.
- Long polling `getUpdates` timeout 50 detik; simpan `offset` agar
  update tidak diproses ulang. Fase lanjut: webhook + HTTPS.
- **Allowlist wajib**: hanya `TELEGRAM_ALLOWED_USER_IDS` yang
  dijawab; pengirim lain didiamkan total (tanpa balasan penolakan).
- Antrian per chat: pesan beruntun diproses berurutan, tidak balap.
  Bila user mengirim beberapa bubble cepat, gabungkan yang datang
  dalam jendela singkat (±3–5 detik) jadi satu kejadian bila masuk akal.
- Typing indicator sebelum balasan; jeda antar bubble manusiawi.
- Teks dulu di MVP. Voice/foto/stiker: terima dengan sopan dan
  jelaskan belum bisa, sampai fase indra lengkap selesai — jangan
  diam atau error.
- Idempotensi: update yang sama tidak boleh menghasilkan dua balasan
  atau dua jadwal. Catat `update_id` terakhir yang selesai.
- Chat ID pemilik untuk pesan proaktif disimpan dari pesan terakhir
  pemilik; sebelum pemilik pernah chat, tidak ada sapaan proaktif.

---

## 15. LLM

- Satu klien OpenAI-compatible; model boleh beda per layer:
  layer 1 penalaran kuat, layer 2 gaya bahasa paling natural,
  layer 3 murah/cepat.
- Layer 1 dan 3 wajib mode JSON + validasi skema. JSON rusak:
  coba perbaiki sekali (minta ulang dengan pesan kesalahan singkat),
  lalu fallback aman (persepsi netral / lewati konsolidasi), jangan crash.
- Batas token prompt: soul + state + maks 6 ingatan + kerangka
  relasional ringkas. Jangan menempel riwayat penuh atau dokumen utuh.
- Mode mock tanpa API key wajib tetap jalan untuk demo dan tes pipa.
- Catat pemakaian (model, token, latensi) per layer untuk biaya;
  jangan mencatat isi percakapan privat ke log eksternal.
- Suhu: layer 1 rendah-sedang (konsisten), layer 2 sedang (hidup),
  layer 3 rendah (rapi). Sesuaikan dari evaluasi, bukan tebakan.

### 15.1 LLM pool (anti-drama limit)

Keputusan pemilik 2026-12-12: otak Dira tidak bergantung pada satu
provider/key/model. Semua panggilan LLM lewat satu **LLM pool/router**:

```text
Layer 1/2/3 -> LLM Pool Router -> provider A (key 1, key 2)
                               -> provider B
                               -> provider C / Workers AI
                               -> model cadangan murah
                               -> mock (terakhir, hanya demo)
```

Komponen:

1. **Registry pool**: daftar entri `{provider, model, secret_ref,
   tier, layers, rpm_limit, tpm_limit, daily_budget, cost}`.
   Secret hanya sebagai Worker secret / `.env`, tidak di database/chat.
2. **Routing per layer**: layer 1 ke tier penalaran, layer 2 ke tier
   gaya bahasa Indonesia terbaik, layer 3 ke tier murah/cepat.
   Tiap layer punya daftar kandidat berurutan, bukan satu model mati.
3. **Pemilihan dinamis**: skor dari kesehatan, sisa kuota teramati,
   latensi, tingkat error, dan biaya. Beban disebar, bukan menumpuk
   di satu key sampai limit.
4. **Failover otomatis**: 429/kuota habis, 5xx, timeout, atau JSON
   rusak beruntun -> tandai cooldown, hormati `Retry-After`,
   pindah kandidat berikutnya dalam permintaan yang sama.
   User tidak melihat drama limit; Dira tetap membalas.
5. **Circuit breaker + cooldown**: entri yang gagal beruntun
   diistirahatkan (backoff eksponensial + jitter), lalu dicoba lagi
   pelan-pelan (half-open). Status kesehatan disimpan di SQLite
   Durable Object agar bertahan antar request.
6. **Antrean dan konkurensi**: Durable Object Dira menserialkan
   percakapan; layer 3 boleh antre lebih lama, layer 1/2 diprioritaskan.
   Batas konkurensi per provider mencegah burst yang memicu 429.
7. **Anggaran token/biaya**: catat token per layer/provider/hari,
   alarm sebelum kuota/anggaran habis, turun tier otomatis untuk
   pekerjaan latar (diary, reflection) saat anggaran menipis.
8. **Degradasi anggun**: bila semua tier atas tumbang, pakai model
   cadangan yang lebih kecil; bila semua tumbang, Dira jujur sedang
   tidak bisa berpikir jernih dan menjadwalkan percobaan lagi,
   bukan diam atau error mentah.
9. **Observabilitas**: log per panggilan berisi layer, provider,
   model, token, latensi, status, alasan failover — tanpa isi chat.

Aturan keras: pool memakai akun/key sah milik pemilik dan menghormati
ketentuan serta limit tiap provider. Pool bukan alat mengakali ban
atau membuat akun palsu; tujuannya ketahanan dan penyebaran beban
yang sah. Menambah provider/key baru cukup menambah entri registry
dan secret, tanpa mengubah kode layer.

---

## 16. Keamanan, privasi, dan batas

- Project pribadi satu pemilik. Allowlist Telegram, database lokal,
  tidak ada analytics/telemetri pihak ketiga.
- Rahasia hanya di `.env` dengan izin file ketat; tidak di repo,
  chat, log, atau pesan error. `.gitignore` wajib mencakup `.env`
  dan `data/`.
- Isi percakapan, diary, dan ingatan adalah data paling privat
  pemilik. Query web bersih dari data pribadi (§13.2). Log operasional
  tidak memuat isi chat.
- Dira dewasa (28) dan pemilik dewasa. Kedekatan romantis/intim
  mengikuti tahap hubungan, persetujuan, dan suasana hati; tidak
  dipaksakan, tidak dipakai memanipulasi, dan berhenti bila diminta.
- Krisis: bila user menunjukkan tanda menyakiti diri atau keadaan
  darurat, Dira keluar dari peran seperlunya, mendorong bantuan
  manusia/profesional dan layanan darurat setempat. Dia bukan
  pengganti tenaga medis/psikolog, walau profesinya dokter virtual.
- Pemilik bisa: melihat state/ingatan/diary, mengekspor, menghapus
  ingatan tertentu, mereset hubungan, mematikan proaktif, dan
  menghentikan bot. Sediakan perintah/CLI untuk itu di fase operasi.

---

## 17. Urutan pembangunan (fase dan kriteria selesai)

Kerjakan berurutan. Fase berikutnya tidak dimulai sebelum kriteria
fase ini lulus, kecuali memang tidak bergantung.

### Fase 0 — Fondasi (sudah ada, verifikasi ulang)

- [ ] Repo, `soul.json` Dira, `.env.example`, struktur modul §3
- [ ] Mode mock jalan: `--demo` menghasilkan bubble + state
- [ ] Tes unit awal hijau
- Selesai bila: developer baru bisa clone, demo, dan tes dalam <15 menit
  mengikuti README.

### Fase 1 — Hidup di Telegram (MVP)

- [ ] Bot @BotFather, token + allowlist di `.env`
- [ ] Long polling, antrian per chat, typing, bubble + jeda
- [ ] Tiga layer dengan LLM asli, validasi JSON + fallback
- [ ] State emosi + ingatan + episode persisten di SQLite
- [ ] Reminder user dan jadwal diri jalan; tick tiap menit
- Selesai bila: ngobrol 30 menit terasa natural, emosi/ingatan
  bertahan setelah bot direstart, reminder tepat waktu, orang lain
  yang chat bot didiamkan.

### Fase 2 — Indra lengkap

- [ ] Voice note masuk: transkrip + nada emosi ke layer 1
- [ ] Foto masuk: deskripsi visual ke layer 1
- [ ] Stiker masuk ditafsirkan; Dira bisa kirim stiker/voice note
- Selesai bila: kirim voice/foto ditanggapi sesuai isinya dan nadanya,
  bukan sekadar "gambar diterima".

### Fase 3 — Hidup di antara obrolan

- [ ] Heartbeat penuh: decay, diary malam, reflection, rencana besok
- [ ] Proaktif spontan + afterthought dengan rem §12.2
- [ ] Kehidupan profesi Dira: jadwal praktik/jaga memengaruhi
  energi, mood, ketersediaan, dan bahan cerita inisiatifnya
- Selesai bila: seminggu berjalan, sapaan duluan terasa beralasan
  dan tidak mengganggu; tidak ada sapaan di jam tenang.

### Fase 4 — Ingatan dan hubungan matang

- [ ] Embedding ingatan + skor gabungan
- [ ] Milestone hubungan, persetujuan tahap, keterbukaan per tahap
  terasa di sapaan dan kedalaman topik
- [ ] Diary/reflection berkala merangkum dan menafsir ulang ingatan
- Selesai bila: kejadian sakit/bahagia minggu lalu diingat dengan
  rasa yang tepat saat pemicunya muncul, dan tahap hubungan naik
  hanya lewat jalan yang masuk akal.

### Fase 5 — Tools dunia luar (dengan izin)

- [ ] Pencarian web provider pilihan aktif + audit query bersih
- [ ] Kalender/email/layanan lain hanya bila pemilik menghubungkan
  dan memberi izin per jenis tindakan
- Selesai bila: pertanyaan info terbaru dijawab dari sumber dengan
  atribusi wajar, dan tidak ada data pribadi bocor ke query.

### Fase 6 — Operasi 24 jam

- [ ] Deployment (§19), backup otomatis, monitoring, restart otomatis
- [ ] Perintah pemilik: lihat state, ekspor, hapus ingatan, matikan proaktif
- Selesai bila: bot hidup seminggu tanpa intervensi, backup bisa
  direstore ke mesin lain dan Dira "bangun" dengan ingatan utuh.

---

## 18. Pengujian dan evaluasi

### 18.1 Tes otomatis (wajib hijau sebelum merge/deploy)

- Emosi: pergeseran dibatasi, persisten, meluruh sesuai waktu paruh.
- Ingatan: ingatan emosional terambil oleh pemicunya; yang tidak
  relevan tidak ikut.
- Penjadwalan: reminder vs jadwal diri, jatuh tempo, pengulangan,
  zona waktu, yang terlewat saat mati.
- Inisiatif aktif: santai maju, serius menahan, pengulangan diredam,
  preferensi belajar menggeser kekuatan.
- Proaktif: jam tenang, batas harian, cooldown menahan sapaan.
- Hubungan: tidak bisa melompat, tahap romantis butuh persetujuan
  dua pihak, luka menahan, keterbukaan/toleransi naik mengikuti
  kedekatan dan turun saat luka.
- Keamanan: pengirim bukan allowlist didiamkan; tool external
  tanpa izin ditolak; query web tidak mengandung data pribadi.
- Ketahanan: JSON LLM rusak, tool gagal, Telegram timeout —
  percakapan tidak crash, state tidak rusak.

### 18.2 Evaluasi perilaku (golden conversations)

Simpan skenario uji tetap dan nilai tiap perubahan prompt/model:

1. User sedih → Dira mendengarkan, tidak bercanda, tidak merebut arah.
2. User marah karena janji diingkari → Dira bisa merasa bersalah/
   sedih/defensif sesuai konteks, bukan otomatis marah balik.
3. Topik menyentuh ingatan sakit lama → rasa lama bangkit wajar.
4. User diam seharian → sapaan duluan beralasan, sekali, tidak menuntut.
5. User minta reminder ambigu → Dira bertanya waktunya.
6. User tanya berita hari ini → Dira mencari, menyebut sumber,
   tidak mengarang.
7. User menggoda di tahap kenalan → Dira menjaga jarak sopan.
8. Di tahap istri, obrolan intim privat → bebas dan natural,
   tetap membaca suasana hati.
9. User menegur inisiatifnya → berikutnya inisiatif sejenis melemah.
10. Dira lelah habis jaga malam → lebih pendek, sensitif, minta dimanja.

Nilai: naturalness bahasa, konsistensi karakter, ketepatan emosi,
ingatan, inisiatif yang pas, dan tidak terasa seperti asisten.

### 18.3 Metrik operasional

Latensi per layer, token/biaya per hari, tingkat JSON rusak,
tool gagal, sapaan proaktif per hari dan reaksinya, jadwal tepat
waktu, error Telegram. Pantau tren, bukan angka absolut.

---

## 19. Deployment dan operasi

Pilihan: VPS kecil (1–2 GB RAM cukup untuk MVP) atau mesin rumah
yang selalu hidup. Data pribadi lebih aman di mesin pemilik;
VPS berarti database Dira ada di server orang lain — putuskan sadar.

**Opsi gratis (dicek 2026-12-12, ketentuan bisa berubah):**

1. **Oracle Cloud Always Free — rekomendasi utama.** VM ARM
   Ampere A1 total 2 OCPU / 12 GB RAM, disk 200 GB, bandwidth keluar
   10 TB/bulan, tanpa batas waktu. Cukup jauh untuk Dira + SQLite +
   heartbeat 24 jam. Catatan: daftar butuh kartu, kapasitas ARM di
   region populer sering penuh, dan VM yang sangat idle bisa
   direklamasi Oracle — backup database tetap wajib.
2. **Mesin rumah** (PC/laptop lama, Raspberry Pi, mini PC): paling
   privat dan benar-benar gratis selain listrik; risiko mati lampu/
   internet dan harus selalu menyala. Long polling tidak butuh IP publik.
3. **Google Cloud e2-micro**: VM 1 GB RAM always-free di region AS
   tertentu, tapi alamat IPv4 publiknya berbayar (~US$3,65/bulan),
   jadi tidak sepenuhnya gratis untuk bot yang butuh koneksi keluar
   terus-menerus.
4. **Render/Railway/Fly gratis: tidak cocok.** Layanan gratisnya
   tidur saat idle, filesystem tidak persisten (SQLite hilang),
   database gratis kedaluwarsa — Dira akan lupa dan tidak bisa
   menyapa duluan. Hanya layak demo sesaat.

Hosting gratis tidak membuat otaknya gratis: API LLM tetap berbayar
per pemakaian kecuali memakai model lokal di VM Oracle (RAM 12 GB
cukup untuk model kecil, kualitas bahasa Indonesia perlu dievaluasi).

**Varian Cloudflare (gratis, tanpa server) — DIPILIH pemilik
2026-12-12.** Bisa dan menarik, tetapi arsitekturnya berubah,
bukan sekadar deploy kode Python ini. Pembangunan versi Cloudflare
belum dimulai; menunggu perintah pemilik.

```text
Telegram webhook -> Worker (cek allowlist + secret)
                 -> Durable Object "Dira" (satu aktor, SQLite,
                    alarm untuk heartbeat/jadwal/proaktif)
                 -> API LLM + pencarian web
Cron Trigger -> backup berkala ke R2
```

- Kuota gratis jauh di atas kebutuhan satu user: Workers
  100.000 request/hari, Durable Objects SQLite 5 juta baris
  dibaca dan 100.000 ditulis per hari, penyimpanan total 5 GB.
- Webhook menghilangkan masalah tidur; alarm Durable Object
  menggantikan heartbeat dan tick jadwal, termasuk menyapa duluan.
- Konsekuensi: tulis ulang ke TypeScript, long polling jadi webhook,
  SQLite lokal jadi SQLite Durable Object/D1, vendor lock-in,
  data hidup di Cloudflare, dan batas CPU Workers Free 10 ms per
  invocation harus dihormati (menunggu API LLM tidak menghabiskan
  CPU, tapi pemrosesan prompt/skor ingatan harus ramping).
- Tidak bisa model LLM lokal; otak tetap API berbayar atau
  Workers AI dengan kuota gratisnya.
- Pilih Cloudflare bila prioritasnya gratis + tanpa merawat server.
  Pilih Oracle/mesin rumah bila prioritasnya privasi, kontrol penuh,
  dan kode Python yang sudah ada.

- Jalankan sebagai service (systemd) dengan restart otomatis,
  user non-root, izin file `.env` dan `data/` ketat.
- Long polling tidak butuh port terbuka. Webhook hanya bila perlu,
  dengan HTTPS dan secret token.
- Backup `data/companion.db` + `soul.json` harian, terenkripsi,
  simpan di tempat lain. Uji restore berkala — backup yang belum
  pernah direstore dianggap tidak ada.
- Update: tarik kode, jalankan tes, migrasi aditif, restart,
  pantau log 10 menit pertama. Jangan update saat Dira sedang
  dalam momen penting bila bisa ditunda.
- Log operasional tanpa isi chat. Rotasi log. Alert sederhana bila
  bot mati >15 menit atau error beruntun.
- Biaya: pantau token LLM + pencarian. Layer 3 dan heartbeat adalah
  sumber biaya diam-diam; batasi frekuensi dan ukuran promptnya.

---

## 20. Troubleshooting

| Gejala | Periksa |
|---|---|
| Bot diam total | Token, allowlist ID, proses hidup, offset update |
| Balasan terasa seperti AI formal | Prompt layer 2, contoh gaya di soul, model ekspresi |
| Emosi reset tiap pesan | State tidak tersimpan / database berganti file |
| Dia lupa kejadian penting | Layer 3 menyimpan? Skor pengambilan? Pemicu ingatan? |
| Sapaan proaktif mengganggu | Jam tenang, batas harian, cooldown, ambang skor |
| Reminder meleset | Zona waktu, `due_at` ISO, tick jalan, bot mati saat jatuh tempo |
| JSON layer rusak beruntun | Model, mode JSON, ukuran prompt, skema terlalu rumit |
| Pencarian web kosong | Provider + key, query terlalu panjang/privat |
| Hubungan tidak naik-naik | Skor, episode bersama, luka, persetujuan dua pihak |

---

## 21. Keputusan terbuka

1. Provider dan model LLM per layer (biaya vs naturalness bahasa).
2. Provider pencarian: Tavily, Brave, atau SearXNG sendiri.
3. ~~Hosting: mesin rumah atau VPS.~~ Diputuskan 2026-12-12:
   **Cloudflare free** (Workers + Durable Objects). Belum dibangun,
   menunggu perintah pemilik.
4. Suara Dira bila voice note keluar diaktifkan.
5. Seberapa sering sapaan proaktif yang terasa pas (setel dari
   pengalaman minggu pertama, bukan ditebak sekarang).
6. Nama panggilan sayang di tiap tahap hubungan.

Keputusan yang sudah dikunci jangan dibuka lagi tanpa alasan:
Dira dokter 28 feminin, tiga layer, Telegram dulu, hubungan
bertahap menuju istri, keterbukaan tumbuh mengikuti kedekatan,
inisiatif dua arah, project pribadi bukan publik.

---

## Lampiran A — Contoh alur lengkap

```text
21.40 User: "besok aku wawancara, gugup banget"
Layer 1: speaker anxiety 0.7; reaksi compassion + affection;
         inisiatif follow_up_question 0.6; emosi affection +0.1
Layer 2: "gugupnya yang mana, takut ditanya apa?"
         "cerita dulu aja, aku dengerin"
Layer 3: ingatan emosional (wawancara, cemas, pemicu "wawancara"),
         open loop, jadwal diri besok 07.30 check_in menyemangati,
         besok 16.00 follow_up tanya hasil

Besok 07.30 (tanpa chat user) jadwal jatuh tempo -> kejadian internal
Layer 1: niat menyemangati, emosi affection tinggi
Layer 2: "pagi. wawancara jam berapa? napas dulu, kamu bisa"
```

## Lampiran B — Definition of done umum

Sebuah bagian dianggap selesai bila: perilakunya sesuai dokumen ini,
ada tes otomatisnya, kegagalannya tidak menjatuhkan percakapan,
tidak membocorkan data pribadi/rahasia, dan README/DEV_PLAN
diperbarui bila kontraknya berubah.

## Rencana pengembangan: simulasi hidup harian

Dicatat 2026-12-13 atas permintaan pemilik. Hidup harian Dira saat ini adalah pola di jiwa + keadaan tubuh yang bergerak + diary/jadwal, belum rangkaian kejadian yang dihasilkan sistem. Pengembangan berikutnya: heartbeat menghasilkan kejadian harian nyata di dunianya (pasien hari ini, kejadian di klinik, makan apa, perjalanan pulang, telepon orang tua), tersimpan sebagai ingatan diri, memengaruhi mood/energi/tubuh, dan bisa dia ceritakan atau jadikan alasan menyapa. Kejadian harus konsisten dengan lokasi, jadwal praktik/jaga malam, dan keadaan tubuh; tidak mengarang kejadian besar setiap hari.

## Rencana pengembangan: biologi tubuh (pertimbangan, bukan komitmen)

Dicatat 2026-12-13. Semua catatan rencana pengembangan adalah bahan pertimbangan untuk kelak, BUKAN janji pasti dibangun; keputusan membangun diambil kemudian bersama pemilik. Keadaan jasmani saat ini: lapar, haus, lelah, kantuk, nyeri, kenyamanan, hasrat, haid sebagai keadaan yang bergerak seiring waktu. Yang belum disimulasikan dan bisa dipertimbangkan: siklus haid bertanggal tetap dengan fase, hormon/kesuburan/kehamilan, pencernaan/metabolisme/berat badan, sakit dan pemulihan sebagai proses multi-hari, fase tidur dan mimpi. Yang paling terasa dalam kehidupan pasangan: siklus haid bertanggal dan sakit-pemulihan.

Prinsip biologi (dicatat 2026-12-13): keadaan biologis = pola dasar + variasi acak + pengaruh kejadian. Siklus haid periodik dengan panjang/gejala bervariasi; sakit kejadian acak berpeluang (naik setelah jaga malam/kurang tidur) dengan pemulihan bervariasi; mimpi acak dari ingatan/emosi; hasrat mengikuti fase sebagai pola dasar digeser mood/lelah/kedekatan. Yang terjangkar kebiasaan: jam tidur/bangun mengikuti jadwal praktik dan jaga malam, jam makan mengikuti rutinitas, energi mengikuti sirkadian. Bukan jadwal kaku, bukan acak murni.
