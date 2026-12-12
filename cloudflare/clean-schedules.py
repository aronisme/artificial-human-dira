import json, subprocess, sys
js = r'''async () => {
  const db = "694ac261-34ed-4ee7-a2cb-ed744354d648";
  const q = async (sql) => {
    const r = await cloudflare.request({method:"POST", path:`/accounts/${accountId}/d1/database/${db}/query`, body:{sql}});
    return r.result?.[0]?.results || [];
  };
  const before = await q("SELECT id,kind,title,due_at FROM dira_schedules WHERE status='active' ORDER BY due_at");
  await q("UPDATE dira_schedules SET status='cancelled' WHERE status='active' AND created_by='self' AND kind IN ('follow_up','check_in') AND created_at < 1797096000000");
  const after = await q("SELECT id,kind,title,due_at FROM dira_schedules WHERE status='active' ORDER BY due_at");
  return {before: before.length, after};
}'''
out = subprocess.run(["/opt/hatch/bin/cloudflare","execute","--arguments-json",json.dumps({"code":js})], capture_output=True, text=True)
print(out.stdout[-2500:]); print(out.stderr[-500:], file=sys.stderr)
