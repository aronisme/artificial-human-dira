import json, subprocess, pathlib, sys, os
code = pathlib.Path(os.environ.get("WORKER_FILE", pathlib.Path.home().joinpath("workspace/artificial-human/cloudflare/src/worker.js"))).read_text()
migrations = json.loads(sys.argv[1]) if len(sys.argv) > 1 else None
metadata = {
  "main_module": "worker.js",
  "compatibility_date": "2026-11-20",
  "compatibility_flags": ["nodejs_compat"],
  "keep_bindings": ["secret_text"],
  "observability": {"enabled": True, "head_sampling_rate": 1},
  "bindings": [
    {"name":"CANONICAL_PERSONA_NAME","type":"plain_text","text":"Nadira"},
    {"name":"DEFAULT_LOCALE","type":"plain_text","text":"id-ID"},
    {"name":"DEFAULT_TIMEZONE","type":"plain_text","text":"Asia/Jakarta"},
    {"name":"ENVIRONMENT","type":"plain_text","text":"production"},
    {"name":"AI","type":"ai"},
    {"name":"CONVERSATION_SESSIONS","type":"durable_object_namespace","class_name":"ConversationSession","namespace_id":"c67bd6bcb42e43ec8e714c39c280c316"},
    {"name":"DB","type":"d1","database_id":"694ac261-34ed-4ee7-a2cb-ed744354d648"},
    {"name":"MEMORY_QUEUE","type":"queue","queue_name":"companion-memory"},
    {"name":"VECTORIZE","type":"vectorize","index_name":"companion-memory-index"},
  ],
}
if migrations: metadata["migrations"] = migrations
if os.environ.get("SETUP_TOKEN"):
    metadata["bindings"].append({"name":"ONE_TIME_SETUP_TOKEN","type":"plain_text","text":os.environ["SETUP_TOKEN"]})
if os.environ.get("DROP_DO_BINDING"):
    metadata["bindings"] = [b for b in metadata["bindings"] if b["type"] != "durable_object_namespace"]
elif os.environ.get("NEW_DO_NAMESPACE"):
    for b in metadata["bindings"]:
        if b["type"] == "durable_object_namespace": b.pop("namespace_id", None)
js = """async () => {
  const code = %s;
  const metadata = %s;
  const form = new FormData();
  form.append("metadata", new Blob([JSON.stringify(metadata)], {type:"application/json"}));
  form.append("worker.js", new Blob([code], {type:"application/javascript+module"}), "worker.js");
  const r = await cloudflare.request({method:"PUT", path:`/accounts/${accountId}/workers/scripts/companion-engine`, body:form});
  return {success:r.success, id:r.result?.id, etag:r.result?.etag, errors:r.errors};
}""" % (json.dumps(code), json.dumps(metadata))
out = subprocess.run(["/opt/hatch/bin/cloudflare","execute","--arguments-json",json.dumps({"code":js})], capture_output=True, text=True)
print(out.stdout[-3000:]); print(out.stderr[-1000:], file=sys.stderr)
sys.exit(out.returncode)
