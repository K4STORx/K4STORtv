const CHANNEL = 'k4stortv';
const AVATAR_ID = '67d5a81d-97ba-45e2-9610-5a4baec9afef';

const twitch = { live: false, failed: false, title: '', followers: null, lastStream: null, checked: 0 };

function formatLastStream(iso) {
  const date = new Date(iso);
  const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86400000);

  if (days < 1) return `today at ${time}`;
  if (days === 1) return `yesterday at ${time}`;

  const day = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  return days <= 30 ? `${day} (${days} days ago)` : day;
}

function createStream() {
  const stream = document.createElement('div');
  stream.className = 'stream';
  stream.append(
    createEmbed(`https://player.twitch.tv/?channel=${CHANNEL}&parent=${location.hostname}&muted=true`, 'Live stream'),
    createEmbed(`https://www.twitch.tv/embed/${CHANNEL}/chat?parent=${location.hostname}`, 'Twitch chat')
  );
  return stream;
}

function renderTwitch() {
  const win = windows.twitch;
  const { live, failed, title, followers, lastStream, checked } = twitch;

  for (const el of [...$$('[data-open="twitch"]'), $('#socials'), win.task]) {
    el.classList.toggle('live', live);
  }

  // stays in the taskbar while live, even when closed
  win.task.hidden = !win.open && !live;

  const showStream = win.open && (live || failed);
  const stream = $('.stream', win.el);
  if (showStream && !stream) $('.panel', win.el).after(createStream());
  if (!showStream) stream?.remove();
  win.el.classList.toggle('streaming', showStream);

  const state = $('#twitch-state');
  if (live) {
    state.innerHTML = '<span class="dot"></span>';
    state.append(title || 'Live');
  } else if (failed) {
    state.textContent = 'Live status unavailable';
  } else {
    state.textContent = checked ? 'Offline' : 'Checking...';
  }

  $('#twitch-followers').textContent =
    followers === null ? '' : `${followers.toLocaleString()} ${followers === 1 ? 'follower' : 'followers'}`;
  $('#twitch-last').textContent = lastStream ? `Last streamed ${formatLastStream(lastStream)}` : '';

  keepOnScreen(win);
}

async function isLive() {
  const res = await request(`https://decapi.me/twitch/uptime/${CHANNEL}`);
  const uptime = await res.text();
  const live = /^\d+ (week|day|hour|minute|second)/.test(uptime);
  if (!live && !uptime.includes('offline')) throw new Error(uptime);
  return live;
}

async function fetchChannel() {
  const res = await request(`https://api.ivr.fi/v2/twitch/user?login=${CHANNEL}`);
  const [user] = await res.json();
  let live = !!user.stream;

  // ivr keeps saying live for a while after a stream ends
  if (live && Date.now() - new Date(user.stream.createdAt) > 180000) {
    live = await isLive().catch(() => true);
  }

  twitch.live = live;
  twitch.title = user.stream?.title ?? '';
  twitch.followers = user.followers ?? twitch.followers;
  twitch.lastStream = user.lastBroadcast?.startedAt ?? twitch.lastStream;

  if (user.logo && !user.logo.includes(AVATAR_ID)) $('#twitch-avatar').src = user.logo;
}

async function fetchBackup() {
  twitch.live = await isLive();
  twitch.title = await request(`https://decapi.me/twitch/title/${CHANNEL}`).then(r => r.text()).catch(() => '');
}

async function checkTwitch() {
  if (document.hidden || !$('#off').hidden || Date.now() - twitch.checked < 60000) return;
  twitch.checked = Date.now();

  try {
    await fetchChannel().catch(fetchBackup);
    twitch.failed = false;
  } catch {
    twitch.live = false;
    twitch.failed = true;
  }

  renderTwitch();
}

windows.twitch.onopen = () => {
  renderTwitch();
  checkTwitch();
};
windows.twitch.onclose = renderTwitch;

checkTwitch();
setInterval(checkTwitch, 90000);
document.addEventListener('visibilitychange', checkTwitch);
