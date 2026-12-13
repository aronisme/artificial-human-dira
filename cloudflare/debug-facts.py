import json, subprocess, sys
js = r'''async () => {
  const db = "694ac261-34ed-4ee7-a2cb-ed744354d648";
  const q = async (sql) => {
    const r = await cloudflare.request({method:"POST", path:`/accounts/${accountId}/d1/database/${db}/query`, body:{sql}});
    return r.result?.[0]?.results || [];
  };
  const facts = await q("SELECT key,value,source FROM dira_user_facts");
  const model = await q("SELECT aspect,conclusion,confidence,evidence_count FROM dira_user_model");
  return {facts, model};
}'''
out = subprocess.run(["/opt/hatch/bin/cloudflare","execute","--arguments-json",json.dumps({"code":js})], capture_output=True, text=True)
print(out.stdout[-5000:]); print(out.stderr[-300:], file=sys.stderr)
