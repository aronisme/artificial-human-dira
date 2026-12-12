# Dira di Cloudflare (pengganti companion-engine)

Worker tunggal `src/worker.js`: Telegram webhook → Durable Object
`ConversationSession` (satu aktor Dira) → tiga layer LLM + LLM pool
multi-provider (Gemini/Groq/Mistral/OpenRouter/Xkiro opsional/Workers AI)
dengan failover 429/5xx/timeout dan cooldown/circuit breaker di DO storage.

Persona: Nadira/Dira, 28, dokter umum virtual, feminin, natural native
Indonesia, bukan pembantu, privat satu pemilik. Hubungan bertahap
kenalan → istri virtual, keterbukaan/toleransi tumbuh mengikuti kedekatan.
Emosi persisten + decay, ingatan emosional di D1 (`dira_*`), inisiatif aktif
dengan rem momen serius, penjadwalan reminder/jadwal diri via alarm DO,
heartbeat/proaktif (jam tenang 23–07 Asia/Jakarta, maks 3/hari, cooldown
4 jam), tool `web_search` Tavily (query kata kunci saja), cron harian.

## Endpoint

- `GET /health`
- `POST /telegram/webhook` — cek header secret Telegram + allowlist
  `ADMIN_TELEGRAM_USER_IDS`; pengirim lain didiamkan.
- `POST /admin/reset-data` — header `x-admin-secret: <ADMIN_AUTH_SECRET>`;
  mengosongkan tabel D1 `dira_*` dan DO storage. Queue/Vectorize tidak bisa
  dipurge lewat binding (pesan antrean lama gagal aman, vektor lama tidak dibaca).
- `POST /admin/setup-webhook` — header admin sama; body opsional `{"url": "..."}`,
  memasang webhook Telegram ke `<origin>/telegram/webhook` + secret token.
- `GET /admin/health` — header admin; tahap hubungan + chat dikenal.

## Deploy replace (tanpa menghapus secret/bindings lama)

Upload `src/worker.js` sebagai module `worker.js` ke script
`companion-engine` yang sama, dengan metadata bindings persis lama:

- `DB` d1 `694ac261-34ed-4ee7-a2cb-ed744354d648`
- `CONVERSATION_SESSIONS` durable_object_namespace `c67bd6bcb42e43ec8e714c39c280c316` class `ConversationSession`
- `MEMORY_QUEUE` queue `companion-memory`
- `VECTORIZE` vectorize index `companion-memory-index`
- `AI` ai
- plain_text: `CANONICAL_PERSONA_NAME=Nadira`, `DEFAULT_LOCALE=id-ID`,
  `DEFAULT_TIMEZONE=Asia/Jakarta`, `ENVIRONMENT=production`
- secret_text (pertahankan yang lama, jangan kirim ulang nilainya):
  `ADMIN_AUTH_SECRET`, `ADMIN_TELEGRAM_USER_IDS`, `GEMINI_KEYS`, `GROQ_KEYS`,
  `MISTRAL_KEYS`, `OPENROUTER_API_KEY`, `TAVILY_API_KEY`,
  `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `XKIRO_API_KEY`
- compatibility_date `2026-11-20`, flags `nodejs_compat`, cron `0 2 * * *`,
  queue consumer `companion-memory` (batch 10, timeout 5, retries 3).
- Class DO sama + migration_tag lama `v1`: tidak perlu migration baru.
  Catatan: data DO/D1 lama persona Airish masih ada sampai
  `POST /admin/reset-data` dipanggil; tabel lama non-`dira_*` tidak disentuh
  kode ini dan perlu dihapus terpisah bila ingin benar-benar bersih.
- Sesudah deploy: `POST /admin/setup-webhook`, lalu chat bot dari akun pemilik.

Secret plural (`GEMINI_KEYS` dll) boleh JSON array, koma, atau newline.
Xkiro hanya masuk pool bila `XKIRO_BASE_URL` + `XKIRO_MODEL` diisi (API-nya
belum diketahui); secretnya tetap dipertahankan.

## Tes

```bash
node --check src/worker.js
node --test tests/worker.test.mjs
```
