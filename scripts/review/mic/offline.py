"""Change only a disposable debug project. Refuse to run in the app checkout."""
import json
from pathlib import Path
import sys
from xml.etree import ElementTree
from zipfile import ZipFile

HERE = Path(__file__).resolve().parent
CONFIG = json.loads((HERE / "capacitor.config.json").read_text())
ANDROID = "{http://schemas.android.com/apk/res/android}"
APP = Path("android/app")


def prepare():
    if Path("capacitor.config.ts").exists() or Path(".env").exists():
        raise SystemExit("Use the isolated review checkout")
    if json.loads(Path("capacitor.config.json").read_text()) != CONFIG:
        raise SystemExit("Unexpected Capacitor config")
    gate = APP / "src/main/java/com/bagomarket/app/CaptureGate.java"
    original = Path("android-custom/CaptureGate.java").read_text()
    if gate.read_text() != original or original.count("bagomarket.shop") != 2:
        raise SystemExit("Review the new native gate first")
    gate.write_text(original.replace("bagomarket.shop", "localhost"))
    with (APP / "build.gradle").open("a") as f:
        f.write('\nandroid { buildTypes { debug { applicationIdSuffix ".capture.review" } } }\n')
    overlay = APP / "src/debug/AndroidManifest.xml"
    overlay.parent.mkdir(exist_ok=True, parents=True)
    with overlay.open("x") as f:
        f.write("""<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">
    <uses-permission android:name="android.permission.INTERNET" tools:node="remove" />
</manifest>
""")


def verify():
    root = ElementTree.parse("packaged.xml").getroot()
    if root.get("package") != "com.bagomarket.app.capture.review":
        raise SystemExit("Wrong test application ID")
    if root.find("application").get(ANDROID + "debuggable") != "true":
        raise SystemExit("Expected debug APK")
    if any(e.get(ANDROID + "name") == "android.permission.INTERNET" for e in root):
        raise SystemExit("Review APK must be offline")
    with ZipFile("bago-capture-review.apk") as apk:
        config = json.loads(apk.read("assets/capacitor.config.json"))
        if config.get("server") != CONFIG["server"] or "url" in config["server"]:
            raise SystemExit("Expected local-only APK")
        for name in ["index.html", "mic.js", "scanner.js"]:
            if apk.read("assets/public/" + name) != (HERE / "www" / name).read_bytes():
                raise SystemExit("Review assets differ")
    print("PASS debug package, offline origin, no Internet permission and capture fixtures")


if sys.argv[1:] == ["--verify"]:
    verify()
elif not sys.argv[1:]:
    prepare()
else:
    raise SystemExit("Unknown argument")
