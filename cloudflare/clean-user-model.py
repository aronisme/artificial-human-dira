import json, subprocess, sys
js = r'''async () => {
  const db = "694ac261-34ed-4ee7-a2cb-ed744354d648";
  const q = async (sql) => {
    const r = await cloudflare.request({method:"POST", path:`/accounts/${accountId}/d1/database/${db}/query`, body:{sql}});
    return r.result?.[0]?.results || [];
  };
  await q("DELETE FROM dira_user_model WHERE aspect NOT IN ('rutinitas_begadang','kesehatan_jangka_panjang','gaya_bicara_iseng')");
  await q("UPDATE dira_user_model SET confidence=0.65, evidence_count=3 WHERE aspect='rutinitas_begadang'");
  return await q("SELECT aspect, conclusion, confidence, evidence_count FROM dira_user_model");
}'''
out = subprocess.run(["/opt/hatch/bin/cloudflare","execute","--arguments-json",json.dumps({"code":js})], capture_output=True, text=True)
print(out.stdout[-3000:]); print(out.stderr[-500:], file=sys.stderr)
