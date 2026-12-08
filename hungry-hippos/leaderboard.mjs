const endpoint = 'https://mdogak-hippo-scores.honedepoch3.chatgpt.site/scores';
const key = 'hippo-leaderboard-v1';
let player = {};
try { player = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
const panel = document.createElement('section');
panel.tabIndex = -1;
panel.innerHTML = `<h2>Leaderboard</h2>
<label>Public nickname <input maxlength="16" placeholder="Choose a nickname" autocomplete="off"></label>
<div><button type="button" data-save>Save to leaderboard</button></div>
<p data-best></p><p data-status role="status"></p><ol></ol>
<button type="button" data-refresh>Refresh scores</button>`;
document.querySelector('aside').append(panel);
const find = selector => panel.querySelector(selector);
const nickname = find('input');
const status = find('[data-status]');
nickname.value = player.nickname || '';
function remember() { try { localStorage.setItem(key, JSON.stringify(player)); } catch {} }
function showBest() {
  find('[data-best]').textContent = Number.isInteger(player.best) ? 'Personal best: ' + player.best + ' points' : 'Finish a full round to set your personal best.';
}
let refreshNumber = 0;
async function refresh() {
  const current = ++refreshNumber;
  const list = find('ol');
  try {
    const response = await fetch(endpoint);
    if (!response.ok) throw Error();
    const scores = await response.json();
    if (current !== refreshNumber) return;
    list.replaceChildren(...scores.map(({nickname, best}) => {
      const li = document.createElement('li');
      li.textContent = nickname + ' · ' + best + ' points';
      return li;
    }));
    if (!scores.length) status.textContent = 'No scores posted yet.';
  } catch { if (current === refreshNumber) status.textContent = 'Leaderboard unavailable. Tap Refresh scores to retry.'; }
}
let saving = false;
async function save() {
  if (saving || !player.nickname || !Number.isInteger(player.best)) return;
  saving = true;
  const submitted = player.best;
  const submittedName = player.nickname;
  let succeeded = false;
  try {
    const response = await fetch(endpoint, {method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({token:player.token, nickname:submittedName, score:submitted})});
    if (!response.ok) throw Error();
    const record = await response.json();
    player.best = Math.max(player.best,record.best);
    remember(); showBest();
    status.textContent = 'Score saved.';
    succeeded = true;
    await refresh();
  } catch { status.textContent = 'Could not post your score. Tap Save to leaderboard to retry.'; }
  finally { saving = false; }
  if (succeeded && (player.best > submitted || player.nickname !== submittedName)) void save();
}
find('[data-save]').onclick = () => {
  const name = nickname.value.trim();
  if (!/^[a-zA-Z0-9 _-]{1,16}$/.test(name)) {
    status.textContent = 'Enter 1–16 letters, numbers, spaces, dashes or underscores.'; nickname.focus(); return;
  }
  player.nickname = name;
  player.token ||= Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2,'0')).join('');
  remember();
  status.textContent = 'Your best score will post as ' + name + ' after a full round.';
  void save();
};
find('[data-refresh]').onclick = refresh;
export function recordScore(score) {
  player.best = Number.isInteger(player.best) ? Math.max(score,player.best) : score;
  remember(); showBest(); void save();
}
export function showLeaderboard() { panel.focus(); panel.scrollIntoView({block:'start'}); void refresh(); }
showBest(); void refresh();
