const channels = $$('.channel').map(el => ({
  el,
  id: el.dataset.channel,
  subscribers: null,
  video: null,
  checked: 0
}));

function renderChannel(channel) {
  const { el, subscribers, video } = channel;
  const player = $('.player', el);

  $('.subscribers', el).textContent =
    subscribers === null ? '' : `${subscribers.toLocaleString()} ${subscribers === 1 ? 'subscriber' : 'subscribers'}`;
  $('.video-title', el).textContent = video?.title ?? '';
  player.replaceChildren();
  if (!video) return;

  const button = document.createElement('button');
  button.setAttribute('aria-label', `Play ${video.title}`);
  button.innerHTML = `<img src="https://i.ytimg.com/vi/${video.id}/hqdefault.jpg" alt=""><span class="play"></span>`;
  button.addEventListener('click', () => {
    channels.filter(other => other !== channel).forEach(renderChannel);
    player.replaceChildren(createEmbed(`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1`, video.title));
  });
  player.append(button);
}

async function fetchProfile(channel) {
  try {
    const res = await request(`https://backend.mixerno.space/api/youtube/estv3/${channel.id}`);
    const { statistics, snippet } = (await res.json()).items[0];
    const photo = snippet?.thumbnails?.default?.url;
    if (photo?.startsWith('https://yt3.')) $('.photo img', channel.el).src = photo;
    if (statistics.subscriberCountAPI === undefined) throw new Error('no subscriber count');
    return statistics.subscriberCountAPI;
  } catch {
    const res = await request(`https://api.socialcounts.org/youtube-live-subscriber-count/${channel.id}`);
    return (await res.json()).counters.api.subscriberCount;
  }
}

async function fetchLatestVideo(channel) {
  const res = await request(`https://decapi.me/youtube/latest_video?id=${channel.id}`);
  const match = (await res.text()).trim().match(/^(.*) - https:\/\/youtu\.be\/([\w-]{11})$/);
  return match && { title: match[1], id: match[2] };
}

async function loadChannel(channel) {
  if (Date.now() - channel.checked < 300000) return;
  channel.checked = Date.now();

  const [subscribers, video] = await Promise.allSettled([fetchProfile(channel), fetchLatestVideo(channel)]);
  channel.subscribers = subscribers.value ?? channel.subscribers;
  channel.video = video.value ?? channel.video;
  if (subscribers.reason || video.reason) channel.checked = 0;

  if (!$('iframe', channel.el)) renderChannel(channel);
  keepOnScreen(windows.youtube);
}

windows.youtube.onopen = () => channels.forEach(loadChannel);
windows.youtube.onclose = () => channels.forEach(renderChannel);
