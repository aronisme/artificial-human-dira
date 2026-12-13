import json, subprocess, sys
js = r'''async () => {
  const db = "694ac261-34ed-4ee7-a2cb-ed744354d648";
  const q = async (sql) => {
    const r = await cloudflare.request({method:"POST", path:`/accounts/${accountId}/d1/database/${db}/query`, body:{sql}});
    return r.result?.[0]?.results || [];
  };
  const now = Date.now();
  await q(`INSERT INTO dira_user_facts (key,value,source,updated_at) VALUES ('tanggal_lahir','16 September 1996','explicit',${now}) ON CONFLICT(key) DO UPDATE SET value=excluded.value, source=excluded.source, updated_at=excluded.updated_at`);
  await q(`INSERT INTO dira_user_facts (key,value,source,updated_at) VALUES ('kota','Aceh Utara','explicit',${now}) ON CONFLICT(key) DO UPDATE SET value=excluded.value, source=excluded.source, updated_at=excluded.updated_at`);
  const facts = await q("SELECT key,value,source FROM dira_user_facts");
  return {facts};
}'''
out = subprocess.run(["/opt/hatch/bin/cloudflare","execute","--arguments-json",json.dumps({"code":js})], capture_output=True, text=True)
print(out.stdout[-2000:]); print(out.stderr[-300:], file=sys.stderr)
