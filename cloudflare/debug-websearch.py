import json, subprocess, sys
js = r'''async () => {
  const db = "694ac261-34ed-4ee7-a2cb-ed744354d648";
  const q = async (sql) => {
    const r = await cloudflare.request({method:"POST", path:`/accounts/${accountId}/d1/database/${db}/query`, body:{sql}});
    return r.result?.[0]?.results || [];
  };
  const eps = await q(`SELECT id, substr(perception,1,900) p FROM dira_episodes WHERE id IN (104,105,121,30,33) ORDER BY id`);
  const mem = await q(`SELECT id, substr(event,1,200) e FROM dira_memories ORDER BY id DESC LIMIT 12`);
  return {eps, mem};
}'''
out = subprocess.run(["/opt/hatch/bin/cloudflare","execute","--arguments-json",json.dumps({"code":js})], capture_output=True, text=True)
print(out.stdout[-8000:]); print(out.stderr[-300:], file=sys.stderr)
