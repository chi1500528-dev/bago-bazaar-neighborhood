const record = document.querySelector("#record");
const scanButton = document.querySelector("#scan");
const discard = document.querySelector("#discard");
const audio = document.querySelector("audio");
const statusLine = document.querySelector("#status");
let capture,
  timer,
  generation = 0;

function stop() {
  clearTimeout(timer);
  if (capture?.state === "recording") capture.stop();
  capture?.stream.getTracks().forEach((track) => track.stop());
  capture = undefined;
}
function clear(message) {
  generation++;
  stop();
  audio.pause();
  if (audio.src) URL.revokeObjectURL(audio.src);
  audio.removeAttribute("src");
  audio.load();
  audio.hidden = discard.disabled = true;
  record.textContent = "Record";
  record.disabled = false;
  scanButton.disabled = false;
  statusLine.textContent = message;
}
record.onclick = async () => {
  if (capture) return stop();
  clear("Waiting for microphone permission…");
  const request = generation;
  record.disabled = true;
  scanButton.disabled = true;
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (request !== generation || document.hidden) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    const recorder = new MediaRecorder(stream);
    capture = recorder;
    const chunks = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    recorder.onerror = () => {
      if (request === generation) clear("Recording failed.");
    };
    recorder.onstop = () => {
      if (request !== generation) return;
      stop();
      if (!chunks.length) return clear("No audio captured.");
      audio.src = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType }));
      audio.hidden = false;
      scanButton.disabled = false;
      record.textContent = "Record again";
      statusLine.textContent = "Ready to play";
    };
    recorder.start();
    record.textContent = "Stop";
    record.disabled = discard.disabled = false;
    statusLine.textContent = "Recording…";
    timer = setTimeout(stop, 5000);
  } catch (error) {
    stream?.getTracks().forEach((track) => track.stop());
    if (request === generation)
      clear(error.name === "NotAllowedError" ? "Permission denied." : "Recording unavailable.");
  }
};
discard.onclick = () => clear("Discarded");
document.addEventListener("visibilitychange", () => {
  if (document.hidden) clear("Ready");
});
window.addEventListener("pagehide", () => clear("Ready"));
