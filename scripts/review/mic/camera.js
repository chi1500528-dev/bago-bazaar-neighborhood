// Bundle the same readers and label encoder as POS and Products into this offline APK.
import { createFrameReader, decodeLuminance, cameraProblem } from "../../../src/lib/barcode-decode";
import { code128Bars } from "../../../src/lib/domain/barcode";

const video = document.querySelector("video");
const result = document.querySelector("#result");
const scan = document.querySelector("#scan");
const check = document.querySelector("#check");
const mic = document.querySelector("#record");
const picker = document.querySelector("input");
const picked = document.querySelector("#picked");
let session = 0,
  stream,
  timer;

function closeCamera(message) {
  session++;
  clearTimeout(timer);
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
  video.srcObject = null;
  video.hidden = true;
  scan.textContent = "Scan barcode";
  check.disabled = mic.disabled = picker.disabled = false;
  result.textContent = message;
}

scan.onclick = async () => {
  if (check.disabled) return closeCamera("Cancelled");
  const current = ++session;
  check.disabled = mic.disabled = picker.disabled = true;
  scan.textContent = "Cancel";
  document.querySelector("audio").pause();
  result.textContent = "Waiting for camera…";
  try {
    const granted = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
    });
    if (current !== session || document.hidden) {
      granted.getTracks().forEach((track) => track.stop());
      return;
    }
    stream = granted;
    video.hidden = false;
    video.srcObject = granted;
    await video.play();
    const read = await createFrameReader();
    if (current !== session) return;
    result.textContent = "Hold a barcode in view";
    const tick = async () => {
      if (current !== session) return;
      const value = await read(video).catch(() => null);
      if (current !== session) return;
      if (value) return closeCamera("Read " + value);
      timer = setTimeout(tick, 160);
    };
    await tick();
  } catch (error) {
    if (current === session)
      closeCamera(
        cameraProblem(error) === "denied" ? "Camera permission denied." : "Camera unavailable.",
      );
  }
};

check.onclick = async () => {
  const original = "2001234567";
  const { bars, modules } = code128Bars(original);
  const width = modules * 3;
  const pixels = new Uint8ClampedArray(width * 80).fill(255);
  for (let row = 0; row < 80; row++) {
    for (const bar of bars)
      pixels.fill(0, row * width + 3 * bar.x, row * width + 3 * (bar.x + bar.width));
  }
  const current = session;
  const decoded = await decodeLuminance(pixels, width, 80).catch(() => null);
  if (current === session)
    result.textContent = decoded === original ? "Code 128 passed · " + decoded : "Decode failed";
};

picker.onchange = () => {
  picked.textContent = picker.files.length ? "Test image selected and released." : "Cancelled";
  picker.value = "";
};
picker.oncancel = () => {
  picked.textContent = "Cancelled";
};
function leave() {
  closeCamera("Ready");
}
window.addEventListener("pagehide", leave);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) leave();
});
