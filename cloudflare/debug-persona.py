import json, subprocess, sys
js = r'''async () => {
  const db = "694ac261-34ed-4ee7-a2cb-ed744354d648";
  const q = async (sql) => {
    const r = await cloudflare.request({method:"POST", path:`/accounts/${accountId}/d1/database/${db}/query`, body:{sql}});
    return r.result?.[0]?.results || [];
  };
  return {
    episodes: await q("SELECT id, substr(user_text,1,220) AS u, substr(reply,1,220) AS r, context, created_at FROM dira_episodes ORDER BY id DESC LIMIT 15"),
    user_model: await q("SELECT category, aspect, conclusion, confidence, evidence, evidence_count FROM dira_user_model ORDER BY confidence DESC LIMIT 20"),
    memories: await q("SELECT kind, substr(event,1,220) AS event, substr(meaning,1,160) AS meaning FROM dira_memories ORDER BY id DESC LIMIT 10"),
  };
}'''
out = subprocess.run(["/opt/hatch/bin/cloudflare","execute","--arguments-json",json.dumps({"code":js})], capture_output=True, text=True)
print(out.stdout[-9000:]); print(out.stderr[-500:], file=sys.stderr)
