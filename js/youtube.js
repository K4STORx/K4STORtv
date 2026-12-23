const YOUTUBE_ID = 'UCdCYEx0cZ3gBc-oB5SQXhNA';

const youtube = { subscribers: null, video: null, checked: 0 };

function renderYoutube() {
  const { subscribers, video } = youtube;
  const player = $('#player');

  $('#subscribers').textContent =
    subscribers === null ? '' : `${subscribers.toLocaleString()} ${subscribers === 1 ? 'subscriber' : 'subscribers'}`;
  $('#video-title').textContent = video?.title ?? '';
  player.replaceChildren();
  if (!video) return;

  const button = document.createElement('button');
  button.setAttribute('aria-label', `Play ${video.title}`);
  button.innerHTML = `<img src="https://i.ytimg.com/vi/${video.id}/hqdefault.jpg" alt=""><span class="play"></span>`;
  button.addEventListener('click', () => {
    player.replaceChildren(createEmbed(`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1`, video.title));
  });
  player.append(button);
}

async function fetchSubscribers() {
  try {
    const res = await request(`https://api.socialcounts.org/youtube-live-subscriber-count/${YOUTUBE_ID}`);
    return (await res.json()).counters.api.subscriberCount;
  } catch {
    const res = await request(`https://backend.mixerno.space/api/youtube/estv3/${YOUTUBE_ID}`);
    return (await res.json()).items[0].statistics.subscriberCountAPI;
  }
}

async function fetchLatestVideo() {
  const res = await request(`https://decapi.me/youtube/latest_video?id=${YOUTUBE_ID}`);
  const match = (await res.text()).trim().match(/^(.*) - https:\/\/youtu\.be\/([\w-]{11})$/);
  return match && { title: match[1], id: match[2] };
}

async function loadYoutube() {
  if (Date.now() - youtube.checked < 300000) return;
  youtube.checked = Date.now();

  const [subscribers, video] = await Promise.allSettled([fetchSubscribers(), fetchLatestVideo()]);
  youtube.subscribers = subscribers.value ?? youtube.subscribers;
  youtube.video = video.value ?? youtube.video;
  if (subscribers.reason || video.reason) youtube.checked = 0;

  if (!$('#player iframe')) renderYoutube();
  keepOnScreen(windows.youtube);
}

windows.youtube.onopen = loadYoutube;
windows.youtube.onclose = renderYoutube;
