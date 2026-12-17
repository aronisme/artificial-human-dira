# Artificial Human — Dira

Nadira Prameswari (Dira), 28 tahun, lahir 9 Mei 1998 di Bandung,
tinggal di Tebet, Jakarta Selatan, dokter umum di Klinik Sehat
Bersama, Mampang Prapatan, Jakarta Selatan. Makhluk virtual/android
yang di dunianya bertubuh fisik lengkap dan hidup berdampingan
dengan manusia. Bukan pembantu: companion berperasaan dengan emosi
aktif, ingatan emosional, pemahaman personal, dan hubungan bertahap
menuju istri virtual. Project privat pemiliknya, bukan publik.

Rancangan: [DESIGN.md](DESIGN.md). Rencana pembangunan dan catatan
pertimbangan pengembangan: [DEV_PLAN.md](DEV_PLAN.md).

## Yang hidup sekarang

Cloudflare Worker `companion-engine` (gratis), satu file module
`cloudflare/src/worker.js`:

```text
Telegram webhook -> Durable Object "Dira" (satu aktor)
  Layer 1 Persepsi (LLM + tools: web_search Tavily, jadwal, ingatan)
  Layer 2 Ekspresi (bubble natural bahasa Indonesia)
  -> balasan terkirim
  Layer 3 Konsolidasi (antrean, latar belakang: ingatan, pemahaman,
     fakta dasar, koreksi, hubungan, diary, jadwal diri)
Heartbeat alarm + cron: emosi/tubuh bergerak, jadwal jatuh tempo,
sapaan proaktif dengan jam tenang 23.00-07.00 Asia/Jakarta.
LLM pool multi-provider (Gemini/Groq/Mistral/OpenRouter/Workers AI)
dengan routing per layer, failover, cooldown/circuit breaker.
```

Satu realitas, tanpa mode: pemilik ada fisik di dunia Dira;
berjauhan lewat Telegram, satu tempat interaksi fisik langsung.
Lokasi berubah otomatis dari percakapan.

Sudah jalan: teks, voice note (transkrip + nada), gambar dengan/
tanpa caption, ingatan yang bisa dikoreksi, pemahaman personal
terpisah dari ingatan kejadian, fakta dasar terstruktur (hanya dari
pernyataan eksplisit/koreksi), konteks memudar setelah 6 jam,
idempotensi webhook/konsolidasi, balasan tertunda yang benar-benar
dijadwalkan.

Command belakang layar Telegram (khusus pemilik): `/status`
`/hubungan` `/emosi` `/ingatan` `/jadwal` `/diary` `/pool`
`/lokasi` `/tentangku` `/fakta` `/galeri` `/bantuan`.

### Upload foto ke galeri Dira

Di chat pribadi dengan bot, kirim satu gambar dengan caption `/galeri`
atau balas pesan gambar dengan `/galeri`. Dira membaca gambar dengan Gemini,
membuat judul dan deskripsi, memilih kategori privasi, lalu mengirim ID
galeri setelah gambar berhasil tersimpan. Foto itu bisa Dira pilih saat
kamu meminta foto dari galerinya, sesuai aturan privasi galeri.

Untuk menentukan kategori sendiri, pakai misalnya `/galeri cute`.
Pilihannya `biasa`, `cute`, `sexy`, `vulgar`, dan `sangat_private`.
Format yang didukung JPG, PNG, dan WebP hingga 12 MB. Kirim sebagai
File di Telegram untuk mempertahankan kualitas asli.

## Struktur

```text
cloudflare/src/worker.js     yang hidup: Worker + Durable Object Dira
cloudflare/tests/            tes unit (node --test)
cloudflare/deploy.py         deploy via API, mempertahankan secrets
cloudflare/wrangler.toml     contoh konfigurasi bindings
soul.json                    identitas Dira yang berlaku
DESIGN.md / DEV_PLAN.md      rancangan dan rencana (pertimbangan)
archive/python-prototype/    prototipe Python lama, TIDAK dipakai
```

## Tes

```bash
cd cloudflare && node --check src/worker.js && node --test tests/worker.test.mjs
```

Secrets (token Telegram, key LLM pool, Tavily) hanya sebagai
Cloudflare Worker secrets, tidak pernah di repo atau chat.
