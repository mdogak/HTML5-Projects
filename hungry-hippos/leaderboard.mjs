const endpoint = 'https://mdogak-hippo-scores.honedepoch3.chatgpt.site/scores';
const storageKey = 'hippo-leaderboard-v1';
let player = {};
try { player = JSON.parse(localStorage.getItem(storageKey)) || {}; } catch {}
const profiles = new Map(Array.isArray(player.profiles) ? player.profiles : []);
if (player.nickname && player.token) profiles.set(player.nickname.toLowerCase(), player.token);

const dialog = document.createElement('dialog');
dialog.className = 'score-dialog';
dialog.setAttribute('aria-labelledby', 'score-heading');
dialog.innerHTML = `<h2 id="score-heading"></h2>
<form><p>Enter your name if you want to save your score to the leaderboard.</p>
<label>Public nickname <input required maxlength="16" autocomplete="off" autocapitalize="words"></label>
<p data-error role="status"></p><div><button type="button" data-skip>Skip</button> <button type="submit">OK</button></div></form>
<section hidden><p data-result></p><ol></ol><p data-status role="status"></p>
<button type="button" data-refresh>Update Leaderboard</button> <button type="button" data-close>Close</button></section>`;
document.body.append(dialog);
const find = selector => dialog.querySelector(selector);
const form = find('form');
const input = find('input');
const board = find('section');
let pendingScore;
let submissionId;
let saving = false;
let fetchNumber = 0;

function openDialog() {
  if (!dialog.open) dialog.showModal();
}

export function showLeaderboard(message = '') {
  ++fetchNumber;
  form.hidden = true;
  board.hidden = false;
  find('h2').textContent = 'Top 100 scores';
  find('[data-result]').textContent = message;
  openDialog();
  find('[data-close]').focus();
  void refresh();
}

async function refresh() {
  const version = ++fetchNumber;
  const status = find('[data-status]');
  const list = find('ol');
  list.replaceChildren();
  status.textContent = 'Loading scores…';
  try {
    const response = await fetch(endpoint, {cache:'no-store'});
    if (!response.ok) throw Error();
    const scores = await response.json();
    if (version !== fetchNumber) return;
    list.replaceChildren(...scores.sort((a,b) => Number(b.best)-Number(a.best)).map(({nickname, best}) => {
      const item = document.createElement('li');
      item.textContent = nickname + ' · ' + best + ' points';
      return item;
    }));
    status.textContent = scores.length ? scores.length + ' saved scores · highest first' : 'No scores posted yet.';
  } catch {
    if (version === fetchNumber) status.textContent = 'Could not load scores. Tap Update Leaderboard to try again.';
  }
}

export function recordScore(score) {
  ++fetchNumber;
  pendingScore = score;
  submissionId = crypto.randomUUID();
  form.hidden = false;
  board.hidden = true;
  find('h2').textContent = 'Your score: ' + score;
  find('[data-error]').textContent = '';
  input.value = player.nickname || '';
  openDialog();
  input.focus();
  input.select();
}

form.onsubmit = async event => {
  event.preventDefault();
  if (saving) return;
  const name = input.value.trim();
  const error = find('[data-error]');
  if (!/^[A-Za-z0-9 _-]{1,16}$/.test(name)) {
    error.textContent = 'Use 1–16 letters, numbers, spaces, dashes or underscores.';
    input.focus();
    return;
  }
  const id = name.toLowerCase();
  if (!profiles.has(id)) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    profiles.set(id, Array.from(bytes, n => n.toString(16).padStart(2, '0')).join(''));
  }
  const token = profiles.get(id);
  player.profiles = [...profiles];
  try { localStorage.setItem(storageKey, JSON.stringify(player)); } catch {}
  saving = true;
  for (const control of form.elements) control.disabled = true;
  error.textContent = 'Saving…';
  try {
    const response = await fetch(endpoint, {method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({token, nickname:name, score:pendingScore, submissionId}), signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw Error();
    const {best} = await response.json();
    Object.assign(player, {nickname:name, token, best});
    try { localStorage.setItem(storageKey, JSON.stringify(player)); } catch {}
    showLeaderboard('Score saved for ' + name + '. Personal best: ' + best + ' points.');
  } catch {
    error.textContent = 'Could not save your score. Tap OK to retry or Skip to continue.';
  } finally {
    saving = false;
    for (const control of form.elements) control.disabled = false;
  }
};
dialog.oncancel = event => { if (saving) event.preventDefault(); };
find('[data-close]').onclick = find('[data-skip]').onclick = () => dialog.close();
find('[data-refresh]').onclick = refresh;
