import json, subprocess, sys
js = r'''async () => {
  const db = "694ac261-34ed-4ee7-a2cb-ed744354d648";
  const q = async (sql) => {
    const r = await cloudflare.request({method:"POST", path:`/accounts/${accountId}/d1/database/${db}/query`, body:{sql}});
    return r.result?.[0]?.results || [];
  };
  return {
    episodes: await q("SELECT id, substr(user_text,1,200) AS user_text, substr(perception,1,600) AS perception, substr(reply,1,400) AS reply, created_at FROM dira_episodes ORDER BY id DESC LIMIT 5"),
    schedules: await q("SELECT * FROM dira_schedules ORDER BY id DESC LIMIT 10"),
    tool_log: await q("SELECT * FROM dira_tool_log ORDER BY id DESC LIMIT 10"),
    proactive: await q("SELECT * FROM dira_proactive_log ORDER BY id DESC LIMIT 5"),
  };
}'''
out = subprocess.run(["/opt/hatch/bin/cloudflare","execute","--arguments-json",json.dumps({"code":js})], capture_output=True, text=True)
print(out.stdout[-6000:]); print(out.stderr[-500:], file=sys.stderr)
