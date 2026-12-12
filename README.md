# Artificial Human — Companion Virtual

Makhluk virtual dengan soul, emosi aktif, dan ingatan emosional.
Bukan pembantu. Untuk sekarang hidup lewat Telegram.
Rancangan lengkap: [DESIGN.md](DESIGN.md).
**Rencana pembangunan untuk developer: [DEV_PLAN.md](DEV_PLAN.md).**

## Cara kerja

```text
Telegram -> Layer 1 Persepsi (LLM + tools) -> Layer 2 Ekspresi (LLM)
         -> balasan terkirim -> Layer 3 Konsolidasi (LLM, latar belakang)
State emosi + ingatan + diary tersimpan di SQLite (data/companion.db)
Heartbeat: emosi meluruh seiring waktu, walau tidak ada pesan.
```

## Tools informasi luar (pencarian web)

Pencarian web adalah tool **layer 1 saja**:

1. Layer 1 menilai pesan. Kalau butuh info luar/terbaru yang tidak
   dia ketahui, dia meminta `web_search` dengan query kata kunci.
2. Sistem menjalankan pencarian ke provider (Tavily / Brave /
   SearXNG self-host), maksimal 3 permintaan, 2 putaran.
3. Hasil (judul, URL, cuplikan) kembali ke layer 1 untuk ditafsirkan:
   mana yang relevan, mana yang bertentangan, apa artinya baginya.
4. Layer 2 menyampaikan dengan kata-katanya sendiri, menyebut
   sumber secara wajar. Bukan menempel hasil pencarian mentah.
5. Layer 3 boleh mencatat fakta/kejadian pentingnya ke ingatan.

Aturan privasi & izin:

- Query hanya kata kunci topik. Data pribadi dan isi ingatan
  **tidak boleh** ikut terkirim ke mesin pencari.
- Tool baca (web search, waktu, cari ingatan) boleh dia pakai sendiri.
- Tool berdampak keluar (kirim pesan ke orang lain, ubah/hapus data,
  uang) wajib izin pemilik — belum diaktifkan di MVP.
- Semua pemakaian tool dicatat di tabel `tool_log`.

Kenapa provider pencarian terpisah, bukan bawaan model? Supaya bisa
diganti (berbayar yang rapi seperti Tavily/Brave, atau gratis
self-host SearXNG), sumbernya jelas, dan biayanya terkendali.

## Penjadwalan & inisiatif

Tool `schedule_create/list/cancel` di layer 1, dua arah:

- **Untuk user**: "ingatkan aku minum obat jam 8" -> jadwal
  `reminder_user`, sekali/harian/mingguan/interval, zona Asia/Jakarta.
  Waktu ambigu ditanyakan dulu, tidak ditebak.
- **Untuk dirinya sendiri**: follow-up, check-in, diary, reflection —
  ditanam layer 3 setelah percakapan, atau dibuat layer 1 atas
  keinginannya sendiri.

Inisiatif/proaktif **bukan** layer 3 saja: layer 3 menanam niat,
heartbeat menilai saatnya (kebutuhan sosial, lama diam, hal belum
selesai, emosi menggantung vs jam tenang, batas sapaan/hari,
cooldown). Jadwal jatuh tempo dan sapaan proaktif masuk lagi sebagai
kejadian internal lewat 3 layer yang sama, jadi tetap terasa seperti
dia — dan dia boleh memutuskan diam.

Di **percakapan aktif** inisiatifnya muncul di dalam balasan: layer 1
mengusulkan kemauannya (bertanya balik, pendapat, mengungkit ingatan,
mengajak, menggoda, memasang batas), lalu sistem meremnya
(`initiative.py`) — momen serius/sedih inisiatif yang merebut arah
ditahan dan dia cukup mendengarkan, inisiatif yang baru dipakai
diredam supaya tidak mengulang, dan layer 3 belajar dari reaksimu
terhadap inisiatif sebelumnya (`initiative_preferences` di state):
yang disambut menguat, yang bikin risih melemah pelan-pelan.

## Menjalankan

Tidak ada dependensi luar: Python 3.11+ saja.

```bash
cd artificial-human

# 1) Demo pipa 3 layer tanpa API key (mode mock)
PYTHONPATH=src python3 -m artificial_human.main --demo "halo, aku senang hari ini"

# 2) Tes emosi & ingatan
python3 -m unittest discover -s tests

# 3) Hidup beneran di Telegram
cp .env.example .env   # isi LLM_API_KEY, TELEGRAM_BOT_TOKEN,
                       # TELEGRAM_ALLOWED_USER_IDS, SEARCH_PROVIDER + key
PYTHONPATH=src python3 -m artificial_human.main --telegram
```

Bot dibuat lewat @BotFather di Telegram. `TELEGRAM_ALLOWED_USER_IDS`
adalah ID Telegram pemilik (bisa dilihat lewat @userinfobot);
bot diam saja untuk orang lain.

## Struktur

```text
soul.json                  identitas, temperamen, nilai, gaya bicara
src/artificial_human/
  config.py                .env: LLM, Telegram, provider pencarian
  db.py                    SQLite: state, memories, episodes, diary, tool_log
  emotion.py               pergeseran emosi (dibatasi) + peluruhan waktu
  memory.py                pengambilan ingatan (relevansi+emosi+kebaruan)
  llm.py                   klien OpenAI-compatible + mode mock
  tools.py                 registry tool + web_search (Tavily/Brave/SearXNG)
  layers.py                layer 1 persepsi, 2 ekspresi, 3 konsolidasi, heartbeat
  telegram_bot.py          long polling, allowlist pemilik
  main.py                  CLI: --demo / --telegram / --heartbeat
tests/                     tes emosi persisten & ingatan emosional
data/companion.db          dibuat otomatis; ini "hidupnya" — backup file ini
```

## Berikutnya

- Voice note (transkrip + nada) dan foto di layer 1
- Embedding untuk ingatan (mengganti pencocokan kata)
- Diary malam + menyapa duluan (heartbeat proaktif, dengan batas)
- Webhook + hosting 24 jam (VPS kecil cukup)
