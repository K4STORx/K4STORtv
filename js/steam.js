const STEAM_NAME = 'K4STOR';
const STEAM_STATES = ['Offline', 'Online', 'Busy', 'Away', 'Snooze', 'Online', 'Online'];

let steamChecked = 0;

async function loadSteam() {
  if (Date.now() - steamChecked < 60000) return;
  steamChecked = Date.now();

  const state = $('#steam-state');
  try {
    const res = await request(`https://playerdb.co/api/player/steam/${STEAM_NAME}`);
    const { personaname, avatarfull, personastate, gameextrainfo } = (await res.json()).data.player.meta;

    $('#steam-name').textContent = personaname;
    if (avatarfull?.startsWith('https://avatars.')) $('#steam-avatar').src = avatarfull;
    state.textContent = gameextrainfo ? 'In game' : STEAM_STATES[personastate] ?? '';
    state.className = gameextrainfo ? 'playing' : personastate ? 'online' : '';
    $('#steam-game').textContent = gameextrainfo ? `Playing ${gameextrainfo}` : '';
  } catch {
    steamChecked = 0;
    state.textContent = '';
    $('#steam-game').textContent = '';
  }
  keepOnScreen(windows.steam);
}

// written by scripts/steam.mjs each time the site is published
async function loadLibrary() {
  try {
    const res = await request('data/steam.json');
    const { games, level } = await res.json();
    $('#steam-library').textContent = `${games.toLocaleString()} games, level ${level}`;
  } catch {}
}

// falls back to a normal tab if the browser blocks the popup
$('#steam-open').addEventListener('click', e => {
  const width = Math.min(1020, screen.availWidth - 40);
  const height = Math.min(780, screen.availHeight - 80);
  const left = Math.round((screen.availWidth - width) / 2);
  const top = Math.round((screen.availHeight - height) / 2);
  const popup = window.open(e.currentTarget.href, 'steam', `popup,width=${width},height=${height},left=${left},top=${top}`);
  if (!popup) return;
  e.preventDefault();
  popup.focus();
});

windows.steam.onopen = () => {
  loadSteam();
  loadLibrary();
};
