#!/usr/bin/env python3
"""Package identical extension sources with a public auth origin; no secrets."""
import argparse, json, re, zipfile
from pathlib import Path
from urllib.parse import urlsplit
p=argparse.ArgumentParser();p.add_argument("--auth-origin",required=True);p.add_argument("--browser",choices=["firefox","chromium"],required=True);p.add_argument("--out",type=Path,required=True);a=p.parse_args()
url=urlsplit(a.auth_origin)
if url.scheme!="https" or not re.fullmatch(r"[A-Za-z0-9.-]+\.[A-Za-z]{2,}",url.netloc) or url.username or url.password or url.path or url.query or url.fragment:
    p.error("use only an HTTPS origin, e.g. https://auth.example.com (no path or slash)")
here=Path(__file__).resolve().parent;root=here/'extension';manifest=json.loads((root/'manifest.json').read_text())
manifest["optional_host_permissions"]=[a.auth_origin+"/*","https://www.googleapis.com/*"]
if a.browser=="firefox":
    manifest["browser_specific_settings"]["gecko"]["data_collection_permissions"]={"required":["none"],
       "optional":["authenticationInfo","websiteContent","personallyIdentifyingInfo"]}
    # Firefox 142+ supplies runtime data-transmission consent.
else:
    manifest.pop("browser_specific_settings",None)
a.out.parent.mkdir(parents=True,exist_ok=True)
with zipfile.ZipFile(a.out,"w",zipfile.ZIP_DEFLATED) as out:
    for file in sorted(root.rglob("*")):
        if not file.is_file():continue
        name=file.relative_to(root).as_posix()
        if name=="manifest.json":out.writestr(name,json.dumps(manifest,ensure_ascii=False,indent=2)+"\n")
        elif name=="drive-release-config.js":out.writestr(name,"globalThis.TESTBIND_AUTH_ORIGIN="+json.dumps(a.auth_origin)+";\n")
        else:out.write(file,name)
