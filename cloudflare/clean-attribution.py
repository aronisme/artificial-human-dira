import json, subprocess, sys
js = r'''async () => {
  const db = "694ac261-34ed-4ee7-a2cb-ed744354d648";
  const q = async (sql) => {
    const r = await cloudflare.request({method:"POST", path:`/accounts/${accountId}/d1/database/${db}/query`, body:{sql}});
    return r.result?.[0]?.results || [];
  };
  const eps = await q("SELECT id, substr(user_text,1,160) u, substr(reply,1,160) r FROM dira_episodes WHERE user_text LIKE '%1998%' OR reply LIKE '%1998%' OR user_text LIKE '%lahir%' OR user_text LIKE '%Maret%' LIMIT 10");
  // bersihkan: hapus fakta birth_date yang tidak jelas sumbernya, gabung pemahaman duplikat,
  // turunkan keyakinan pemahaman kesehatan yang lahir dari ceramah Dira sendiri
  await q("DELETE FROM dira_user_facts WHERE key='birth_date'");
  await q("DELETE FROM dira_user_model WHERE aspect IN ('gaya_bicara','gaya_bicara_balasan_iseng','kesehatan_tidur','kesehatan_begadang','sikap_terhadap_kesehatan')");
  await q("UPDATE dira_user_model SET confidence=0.55, evidence_count=3, conclusion='kerja malam dan terbiasa aktif lewat tengah malam' WHERE aspect='rutinitas_begadang'");
  await q("UPDATE dira_user_model SET confidence=0.5 WHERE aspect='kesehatan_jangka_panjang'");
  const facts = await q("SELECT key,value FROM dira_user_facts");
  const model = await q("SELECT aspect,conclusion,confidence,evidence_count FROM dira_user_model");
  return {eps, facts, model};
}'''
out = subprocess.run(["/opt/hatch/bin/cloudflare","execute","--arguments-json",json.dumps({"code":js})], capture_output=True, text=True)
print(out.stdout[-5000:]); print(out.stderr[-300:], file=sys.stderr)
