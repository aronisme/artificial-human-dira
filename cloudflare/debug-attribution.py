import json, subprocess, sys
js = r'''async () => {
  const db = "694ac261-34ed-4ee7-a2cb-ed744354d648";
  const q = async (sql) => {
    const r = await cloudflare.request({method:"POST", path:`/accounts/${accountId}/d1/database/${db}/query`, body:{sql}});
    return r.result?.[0]?.results || [];
  };
  const facts = await q("SELECT key,value,source FROM dira_user_facts");
  const model = await q("SELECT aspect,category,conclusion,confidence,evidence_count FROM dira_user_model ORDER BY updated_at DESC LIMIT 15");
  const eps = await q("SELECT id, substr(user_text,1,140) u, substr(reply,1,200) r, created_at FROM dira_episodes ORDER BY id DESC LIMIT 10");
  const mem = await q("SELECT id,kind,substr(event,1,160) e,created_at FROM dira_memories ORDER BY id DESC LIMIT 10");
  const sched = await q("SELECT id,kind,title,status,due_at FROM dira_schedules ORDER BY id DESC LIMIT 8");
  return {facts, model, eps, mem, sched, now: Date.now()};
}'''
out = subprocess.run(["/opt/hatch/bin/cloudflare","execute","--arguments-json",json.dumps({"code":js})], capture_output=True, text=True)
print(out.stdout[-9000:]); print(out.stderr[-500:], file=sys.stderr)
