"""Apply Bago's native files after Capacitor sync or check a packaged manifest on stdin."""
import shutil
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

HERE = Path(__file__).resolve().parent
ANDROID = "http://schemas.android.com/apk/res/android"
ET.register_namespace("android", ANDROID)
NAME = f"{{{ANDROID}}}name"
REQUIRED = f"{{{ANDROID}}}required"
PERMISSIONS = ("android.permission.RECORD_AUDIO", "android.permission.MODIFY_AUDIO_SETTINGS")
MIC = "android.hardware.microphone"


def verify(root):
    for permission in PERMISSIONS:
        matches = [e for e in root.findall("uses-permission") if e.get(NAME) == permission]
        if len(matches) != 1 or f"{{{ANDROID}}}maxSdkVersion" in matches[0].attrib:
            raise ValueError(f"Expected one unrestricted {permission}")
    features = [e.get(REQUIRED) for e in root.findall("uses-feature") if e.get(NAME) == MIC]
    if features != ["false"]:
        raise ValueError("Microphone hardware must remain optional")


def apply(main):
    manifest = main / "AndroidManifest.xml"
    tree = ET.parse(manifest, parser=ET.XMLParser(target=ET.TreeBuilder(insert_comments=True)))
    root = tree.getroot()
    for permission in PERMISSIONS:
        if not any(e.get(NAME) == permission for e in root.findall("uses-permission")):
            ET.SubElement(root, "uses-permission", {NAME: permission})
    if not any(e.get(NAME) == MIC for e in root.findall("uses-feature")):
        ET.SubElement(root, "uses-feature", {NAME: MIC, REQUIRED: "false"})
    verify(root)
    dest = main / "java/com/bagomarket/app"
    if not (dest / "MainActivity.java").is_file():
        raise FileNotFoundError("Generate com.bagomarket.app with Capacitor before applying overrides")
    ET.indent(tree, space="    ")
    tree.write(manifest, encoding="utf-8", xml_declaration=True)
    for src in ("MainActivity.java", "MicrophoneGate.java"):
        shutil.copyfile(HERE / src, dest / src)


if __name__ == "__main__":
    if sys.argv[1:] == ["--verify"]:
        verify(ET.parse(sys.stdin.buffer).getroot())
    elif not sys.argv[1:]:
        apply(HERE.parent / "android/app/src/main")
    else:
        raise SystemExit("Usage: apply.py [--verify]")
