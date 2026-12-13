import json, subprocess, sys
js = r'''async () => {
  const db = "694ac261-34ed-4ee7-a2cb-ed744354d648";
  const q = async (sql) => {
    const r = await cloudflare.request({method:"POST", path:`/accounts/${accountId}/d1/database/${db}/query`, body:{sql}});
    return r.result?.[0]?.results || [];
  };
  const start = Date.UTC(2026,11,12,17,0,0); // 2026-12-13 00:00 Jakarta
  const eps = await q(`SELECT id, user_text u, reply r, perception p, context, created_at t FROM dira_episodes WHERE created_at>=${start} ORDER BY id`);
  const tools = await q(`SELECT id,tool,args,ok,created_at t FROM dira_tool_log WHERE created_at>=${start} ORDER BY id`);
  const sched = await q(`SELECT id,created_by,kind,title,status,due_at,created_at FROM dira_schedules ORDER BY id DESC LIMIT 20`);
  const mem = await q(`SELECT id,kind,event,created_at FROM dira_memories WHERE created_at>=${start} ORDER BY id`);
  const model = await q(`SELECT aspect,conclusion,confidence,evidence_count,updated_at FROM dira_user_model ORDER BY updated_at DESC`);
  const facts = await q(`SELECT key,value,source,updated_at FROM dira_user_facts`);
  const pro = await q(`SELECT id,reason,created_at FROM dira_proactive_log WHERE created_at>=${start} ORDER BY id`);
  return {start, now: Date.now(), eps, tools, sched, mem, model, facts, pro};
}'''
out = subprocess.run(["/opt/hatch/bin/cloudflare","execute","--arguments-json",json.dumps({"code":js})], capture_output=True, text=True)
open("/tmp/dira-today.json","w").write(out.stdout)
print(out.stdout[:200]); print(out.stderr[-500:], file=sys.stderr); print("bytes", len(out.stdout))
