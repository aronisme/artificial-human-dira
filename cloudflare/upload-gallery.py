import base64, io, json, os, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
# HD upload ke R2 lewat /admin/gallery-hd.
# Re-upload foto lama:  id|file
# Foto baru:            file|title|privacy|description
TOKEN = os.environ["DIRA_SETUP_TOKEN"]
URL = "https://companion-engine.adobestpro.workers.dev/admin/gallery-hd"
def payload(spec):
    parts = spec.split("|")
    if len(parts) == 2:
        gid, fn = parts; body = {"id": int(gid)}
    else:
        fn, title, priv, desc = parts
        body = {"title": title, "privacy": priv, "description": desc}
    im = Image.open(fn).convert("RGB"); im.thumbnail((1080, 1920))
    buf = io.BytesIO(); im.save(buf, "JPEG", quality=92)
    body["b64"] = base64.b64encode(buf.getvalue()).decode()
    body["mime"] = "image/jpeg"
    return fn, body
def one(spec):
    fn, body = payload(spec)
    req = urllib.request.Request(URL, data=json.dumps(body).encode(),
        headers={"content-type": "application/json", "x-setup-token": TOKEN,
                 "User-Agent": "muse-custom-connector/1.0"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return fn, r.read().decode()[:200]
with ThreadPoolExecutor(len(sys.argv[1:])) as ex:
    for fn, out in ex.map(one, sys.argv[1:]):
        print(fn, out)
