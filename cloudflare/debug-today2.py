import json, subprocess, sys
# batch episodes without perception, ids > 20
for lo in range(20, 140, 15):
    js = r'''async () => {
      const db = "694ac261-34ed-4ee7-a2cb-ed744354d648";
      const q = async (sql) => {
        const r = await cloudflare.request({method:"POST", path:`/accounts/${accountId}/d1/database/${db}/query`, body:{sql}});
        return r.result?.[0]?.results || [];
      };
      const start = Date.UTC(2026,11,12,17,0,0);
      const eps = await q(`SELECT id, substr(user_text,1,200) u, substr(reply,1,600) r, length(reply) rl, context, created_at t FROM dira_episodes WHERE created_at>=${start} AND id>${LO} AND id<=${LO}+15 ORDER BY id`);
      return {eps};
    }'''.replace("${LO}", str(lo))
    out = subprocess.run(["/opt/hatch/bin/cloudflare","execute","--arguments-json",json.dumps({"code":js})], capture_output=True, text=True)
    open(f"/tmp/dira-eps-{lo}.json","w").write(out.stdout)
    print(lo, len(out.stdout), out.stderr[-200:])
# tools + aggregates
js = r'''async () => {
  const db = "694ac261-34ed-4ee7-a2cb-ed744354d648";
  const q = async (sql) => {
    const r = await cloudflare.request({method:"POST", path:`/accounts/${accountId}/d1/database/${db}/query`, body:{sql}});
    return r.result?.[0]?.results || [];
  };
  const start = Date.UTC(2026,11,12,17,0,0);
  const agg = await q(`SELECT COUNT(*) n, AVG(length(reply)) avg_len, MAX(length(reply)) max_len, SUM(CASE WHEN reply='' THEN 1 ELSE 0 END) empty FROM dira_episodes WHERE created_at>=${start}`);
  const tools = await q(`SELECT id,tool,substr(args,1,200) args,ok,created_at t FROM dira_tool_log WHERE created_at>=${start} ORDER BY id`);
  const sched = await q(`SELECT id,created_by,kind,substr(title,1,80) title,status,due_at FROM dira_schedules ORDER BY id DESC LIMIT 15`);
  const facts = await q(`SELECT key,value,source FROM dira_user_facts`);
  const model = await q(`SELECT aspect,substr(conclusion,1,120) conclusion,confidence,evidence_count FROM dira_user_model`);
  return {agg, tools, sched, facts, model, now: Date.now()};
}'''
out = subprocess.run(["/opt/hatch/bin/cloudflare","execute","--arguments-json",json.dumps({"code":js})], capture_output=True, text=True)
open("/tmp/dira-agg.json","w").write(out.stdout)
print("agg", len(out.stdout))
