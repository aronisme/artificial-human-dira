import json, subprocess, sys
js = r'''async () => {
  const db = "694ac261-34ed-4ee7-a2cb-ed744354d648";
  const q = async (sql) => {
    const r = await cloudflare.request({method:"POST", path:`/accounts/${accountId}/d1/database/${db}/query`, body:{sql}});
    return r.result?.[0]?.results || [];
  };
  const tryQ = async (sql) => { try { return await q(sql); } catch { return []; } };
  await tryQ("ALTER TABLE dira_tool_log ADD COLUMN error TEXT");
  await tryQ("ALTER TABLE dira_user_model ADD COLUMN last_evidence_day TEXT");
  const klinik = await q("SELECT id,substr(event,1,160) e FROM dira_memories WHERE lower(event) LIKE '%tinggal%klinik%' OR lower(event) LIKE '%rumahku di klinik%' OR lower(event) LIKE '%tinggal di tempat praktik%'");
  // Pemahaman: 16 -> 5, gabung duplikat, keyakinan wajar
  await q("DELETE FROM dira_user_model WHERE aspect IN ('gaya_bicara','gaya_bicara_mengalihkan','keras_kepala_soal_istirahat','kesehatan','kesehatan_jangka_panjang','kesehatan_makan','kesehatan_prioritas','rutinitas_makan_malam','rutinitas_makan_sore','rutinitas_sarapan','rutinitas_tidur_pasca_begadang')");
  await q("UPDATE dira_user_model SET confidence=0.55, evidence_count=3, conclusion='kerja malam dan terbiasa aktif lewat tengah malam' WHERE aspect='rutinitas_begadang'");
  await q("UPDATE dira_user_model SET confidence=0.5, evidence_count=3 WHERE aspect='gaya_bicara_iseng'");
  await q("UPDATE dira_user_model SET confidence=0.45, evidence_count=3, conclusion='kadang mengabaikan kebutuhan istirahat demi pekerjaan' WHERE aspect='kesehatan_tidur'");
  await q("UPDATE dira_user_model SET confidence=0.5, evidence_count=3, conclusion='kadang makan terlambat, terutama setelah begadang' WHERE aspect='rutinitas_makan'");
  // Ingatan duplikat emoji cium: hapus 92, simpan 91
  await q("DELETE FROM dira_memories WHERE id=92");
  // Koreksi tanggal lahir Dira: 9 Mei 1998, bukan 12 Maret 1998
  await q("UPDATE dira_memories SET corrected=1, correction='Aron membagikan tanggal lahirnya (16 September 1996) dan menanyakan tanggal lahirku. Tanggal lahirku yang benar 9 Mei 1998 di Bandung; jawaban 12 Maret 1998 waktu itu keliru.' WHERE id=56");
  // Koreksi ingatan tinggal di klinik bila ada
  for (const m of klinik) {
    await q(`UPDATE dira_memories SET corrected=1, correction='Aku tidak tinggal di klinik. Rumahku apartemen kecil di Tebet, Jakarta Selatan; klinik di Mampang adalah tempatku praktik.' WHERE id=${Number(m.id)}`);
  }
  // Follow-up nagging: sisakan maks 1 (id 18), batalkan 20 dan 23
  await q("UPDATE dira_schedules SET status='cancelled' WHERE id IN (20,23) AND status='active'");
  const model = await q("SELECT aspect,confidence,evidence_count FROM dira_user_model ORDER BY aspect");
  const sched = await q("SELECT id,kind,title,recurrence FROM dira_schedules WHERE status='active'");
  const mem = await q("SELECT id,corrected,substr(correction,1,100) c FROM dira_memories WHERE id IN (56,91,92)");
  return {klinik, model, sched, mem};
}'''
out = subprocess.run(["/opt/hatch/bin/cloudflare","execute","--arguments-json",json.dumps({"code":js})], capture_output=True, text=True)
print(out.stdout[-6000:]); print(out.stderr[-500:], file=sys.stderr)
