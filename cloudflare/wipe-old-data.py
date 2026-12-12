import json, subprocess, sys
js = r'''async () => {
  const db = "694ac261-34ed-4ee7-a2cb-ed744354d648";
  const q = async (sql) => cloudflare.request({method:"POST", path:`/accounts/${accountId}/d1/database/${db}/query`, body:{sql}});
  const list = await q("SELECT type,name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'");
  const objs = list.result?.[0]?.results || [];
  const dropped = [];
  let pending = objs;
  for (let pass = 0; pass < 6 && pending.length; pass++) {
    const next = [];
    for (const kind of ["trigger","view","table"]) {
      for (const o of pending.filter(o => o.type === kind)) {
        try {
          await q(`DROP ${kind.toUpperCase()} IF EXISTS "${String(o.name).replaceAll('"','""')}"`);
          dropped.push(o.name);
        } catch(e) { next.push(o); }
      }
    }
    if (next.length === pending.length) { pending = next; break; }
    pending = next;
  }
  const after = await q("SELECT count(*) AS c FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'");
  // Vectorize: hapus indeks lama, buat ulang kosong dengan konfigurasi sama
  let vectorize = "ok";
  try {
    await cloudflare.request({method:"DELETE", path:`/accounts/${accountId}/vectorize/v2/indexes/companion-memory-index`});
    await cloudflare.request({method:"POST", path:`/accounts/${accountId}/vectorize/v2/indexes`, body:{name:"companion-memory-index", config:{dimensions:1024, metric:"cosine"}}});
  } catch(e) { vectorize = String(e.message || e); }
  // Queue purge
  let queue = "ok";
  try {
    await cloudflare.request({method:"POST", path:`/accounts/${accountId}/queues/fa09ae1285d8477eb98e80b94c73fe83/purge`, body:{}});
  } catch(e) { queue = String(e.message || e); }
  return {dropped_count: dropped.length, pending: pending.map(o=>o.name), tables_left: after.result?.[0]?.results, vectorize, queue};
}'''
out = subprocess.run(["/opt/hatch/bin/cloudflare","execute","--arguments-json",json.dumps({"code":js})], capture_output=True, text=True)
print(out.stdout[-3000:]); print(out.stderr[-1000:], file=sys.stderr)
