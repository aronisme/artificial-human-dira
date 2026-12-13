import json, subprocess, sys
js = r'''async () => {
  const db = "694ac261-34ed-4ee7-a2cb-ed744354d648";
  const q = async (sql) => {
    const r = await cloudflare.request({method:"POST", path:`/accounts/${accountId}/d1/database/${db}/query`, body:{sql}});
    return r.result?.[0]?.results || [];
  };
  const eps = await q("SELECT id, substr(user_text,1,120) u, substr(reply,1,160) r, context, created_at FROM dira_episodes ORDER BY id DESC LIMIT 8");
  const tools = await q("SELECT tool,status,substr(args,1,80) a,substr(result,1,120) res,created_at FROM dira_tool_log ORDER BY id DESC LIMIT 8");
  const sched = await q("SELECT id,kind,title,status,due_at FROM dira_schedules ORDER BY id DESC LIMIT 8");
  return {eps, tools, sched, now: Date.now()};
}'''
out = subprocess.run(["/opt/hatch/bin/cloudflare","execute","--arguments-json",json.dumps({"code":js})], capture_output=True, text=True)
print(out.stdout[-6000:]); print(out.stderr[-500:], file=sys.stderr)
