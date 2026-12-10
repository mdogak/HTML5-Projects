const toggle = document.querySelector('#record');
const status = document.querySelector('#record-status');
const save = document.querySelector('#save-video');
const preview = document.querySelector('#selfie-preview');
const dialogSave = document.createElement('a');
dialogSave.className = 'save-video';
dialogSave.textContent = 'Save video';
dialogSave.hidden = true;
document.querySelector('.score-dialog').append(dialogSave);
let active, url;
function message(text) { status.textContent = text; }
function clear() {
  if (url) URL.revokeObjectURL(url);
  url = undefined;
  for (const link of [save, dialogSave]) { link.hidden = true; link.removeAttribute('href'); }
  preview.hidden = true;
  preview.removeAttribute('src');
}
export async function prepareRecording() {
  await stopRecording();
  clear();
  message(toggle.checked ? 'Recording starts with your round.' : 'Recording off.');
}
export function startRecording(stream) {
  if (!toggle.checked) return;
  if (!window.MediaRecorder) { message('Video recording is unavailable in this browser.'); return; }
  try {
    const types = ['video/mp4', 'video/webm;codecs=vp8', 'video/webm'];
    const mimeType = types.find(type => MediaRecorder.isTypeSupported(type));
    const recorder = new MediaRecorder(stream, mimeType ? {mimeType} : undefined);
    const chunks = [];
    const date = new Date().toISOString().replace(/[:.]/g, '-');
    let resolve;
    const done = new Promise(finish => { resolve = finish; });
    const current = {recorder, done};
    active = current;
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = () => { current.failed = true; message('Recording failed. Start another round to try again.'); };
    recorder.onstop = () => {
      if (active === current) {
        active = undefined;
        if (!current.failed && chunks.length) {
          const blob = new Blob(chunks, {type:recorder.mimeType || chunks[0].type});
          url = URL.createObjectURL(blob);
          const filename = 'Hungry-Hippos-' + date + (blob.type.includes('mp4') ? '.mp4' : '.webm');
          for (const link of [save, dialogSave]) {
            link.href = url; link.download = filename; link.hidden = false;
          }
          preview.src = url; preview.hidden = false;
          message('Your latest selfie video is ready to save.');
        } else if (!current.failed) message('No video was captured this round.');
      }
      resolve();
    };
    recorder.start(1000);
    message('Recording your front camera');
  } catch {
    active = undefined;
    message('Could not start recording. You can still play.');
  }
}
export function stopRecording() {
  if (!active) return Promise.resolve();
  const {recorder, done} = active;
  if (recorder.state !== 'inactive') {
    message('Finishing your video…');
    recorder.stop();
  }
  return done;
}
toggle.onchange = () => message(toggle.checked ? 'Recording starts with your round.' : 'Recording off.');
