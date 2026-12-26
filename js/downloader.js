const GIF_SECONDS = 10;
const GIF_SIZE = 480;
const GIF_DELAY = 7;
const VIDEO_HOST = 'https://video.twimg.com/';

const downloadForm = $('#download-form');
const downloadResult = $('#download-result');
const downloadChoice = $('#download-choice');
const downloadButton = $('#download-save');

const post = { id: '', author: '', videos: [], task: null };

function downloadStatus(text, isError = false) {
  const status = $('#downloader .status');
  status.textContent = text;
  status.classList.toggle('error', isError);
}

function showProgress(share) {
  $('#download-progress').hidden = share === null;
  $('#download-progress div').style.width = `${Math.round((share ?? 0) * 100)}%`;
}

const postId = link => link.match(/(?:x|twitter|fxtwitter|vxtwitter|fixupx)\.com\/\w+\/status(?:es)?\/(\d+)/i)?.[1];

const chosenVideo = () => post.videos[downloadChoice.selectedOptions[0]?.dataset.video];
const wantsGif = () => downloadChoice.value === 'gif';

function readVideo(media) {
  const files = (media.formats ?? [])
    .filter(file => file.container === 'mp4' && file.url.startsWith(VIDEO_HOST))
    .map(file => {
      const [, width, height] = file.url.match(/\/(\d+)x(\d+)\//) ?? [0, media.width, media.height];
      return { url: file.url, width: Number(width), height: Number(height) };
    })
    .sort((a, b) => b.width * b.height - a.width * a.height);
  return { files, isGif: media.type === 'gif', seconds: media.duration, thumbnail: media.thumbnail_url };
}

function fillChoices() {
  downloadChoice.replaceChildren();
  post.videos.forEach((video, i) => {
    const prefix = post.videos.length > 1 ? `${i + 1}: ` : '';
    const add = (value, text) => {
      const option = new Option(prefix + text, value);
      option.dataset.video = i;
      downloadChoice.add(option);
    };
    const gif = () => add('gif', video.seconds > GIF_SECONDS ? `GIF, ${GIF_SECONDS} seconds` : 'GIF');

    if (video.isGif) gif();
    video.files.forEach((file, n) => add(n, `MP4, ${file.width} × ${file.height}`));
    if (!video.isGif) gif();
  });
}

function renderChoice() {
  const video = chosenVideo();
  const minutes = Math.floor(video.seconds / 60);
  const seconds = String(Math.round(video.seconds % 60)).padStart(2, '0');

  $('#download-thumb').src = video.thumbnail;
  $('#download-info').textContent = video.isGif ? 'GIF' : `Video, ${minutes}:${seconds}`;
  $('#download-start-row').hidden = !wantsGif() || video.seconds <= GIF_SECONDS;
  $('#download-start').max = Math.max(0, Math.floor(video.seconds - 1));
  $('#download-open').hidden = true;
}

async function findPost(link) {
  const id = postId(link);
  downloadResult.hidden = true;
  if (!id) {
    downloadStatus('That is not a link to an X post', true);
    return;
  }

  downloadStatus('Looking for the video...');
  try {
    const res = await request(`https://api.fxtwitter.com/i/status/${id}`);
    const { tweet } = await res.json();
    const videos = (tweet.media?.videos ?? []).map(readVideo).filter(video => video.files.length);
    if (!videos.length) {
      downloadStatus('There is no video or GIF in that post', true);
      return;
    }

    Object.assign(post, { id, author: tweet.author.screen_name.replace(/\W/g, ''), videos });
    $('#download-author').textContent = `@${post.author}`;
    fillChoices();
    renderChoice();
    downloadResult.hidden = false;
    downloadStatus('Only save videos you have permission to use');
  } catch (err) {
    console.error(err);
    downloadStatus('Could not find that post. It may be private or deleted', true);
  }
  keepOnScreen(windows.downloader);
}

async function fetchVideo(url, signal) {
  // X turns the request away if it names another site
  const res = await fetch(url, { referrerPolicy: 'no-referrer', signal });
  if (!res.ok) throw new Error(`${res.status} ${url}`);

  const total = Number(res.headers.get('content-length'));
  const reader = res.body.getReader();
  const chunks = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    const megabytes = n => (n / 1048576).toFixed(1);
    downloadStatus(`Downloading ${megabytes(loaded)}${total ? ` of ${megabytes(total)}` : ''} MB`);
    if (total) showProgress(loaded / total);
  }
  return new Blob(chunks, { type: 'video/mp4' });
}

function videoEvent(video, name) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`No ${name}`)), 15000);
    const settle = fn => () => {
      clearTimeout(timer);
      fn();
    };
    video.addEventListener(name, settle(resolve), { once: true });
    video.addEventListener('error', settle(() => reject(new Error('Could not read the video'))), { once: true });
  });
}

async function makeGif(blob, start, signal) {
  const video = document.createElement('video');
  const url = URL.createObjectURL(blob);
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  try {
    const ready = videoEvent(video, 'loadeddata');
    video.src = url;
    await ready;

    const scale = Math.min(1, GIF_SIZE / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext('2d', { willReadFrequently: true });

    const grab = async time => {
      signal.throwIfAborted();
      const seeked = videoEvent(video, 'seeked');
      video.currentTime = time;
      await seeked;
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      return context.getImageData(0, 0, canvas.width, canvas.height).data;
    };

    const from = clamp(start, 0, Math.max(0, video.duration - 1));
    const length = Math.min(GIF_SECONDS, video.duration - from);
    const frames = Math.max(1, Math.floor(length / (GIF_DELAY / 100)));

    downloadStatus('Picking colors...');
    const counts = new Uint32Array(32768);
    const samples = Math.min(12, frames);
    for (let i = 0; i < samples; i++) countColors(counts, await grab(from + 0.01 + (length * i) / samples));

    const gif = new GifWriter(canvas.width, canvas.height, buildPalette(counts), GIF_DELAY);
    for (let i = 0; i < frames; i++) {
      gif.addFrame(await grab(from + 0.01 + (i * GIF_DELAY) / 100));
      downloadStatus(`Making the GIF, ${Math.round(((i + 1) / frames) * 100)}%`);
      showProgress((i + 1) / frames);
    }
    return gif.finish();
  } finally {
    video.removeAttribute('src');
    URL.revokeObjectURL(url);
  }
}

function saveFile(blob, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

async function downloadPost() {
  const video = chosenVideo();
  const gif = wantsGif();
  const file = gif
    ? video.files.findLast(({ width, height }) => Math.min(width, height) >= 360) ?? video.files[0]
    : video.files[downloadChoice.value];
  const name = `${post.author}-${post.id}.${gif ? 'gif' : 'mp4'}`;

  post.task = new AbortController();
  const { signal } = post.task;
  downloadButton.disabled = downloadChoice.disabled = true;
  $('#download-open').hidden = true;
  showProgress(0);

  try {
    let blob = await fetchVideo(file.url, signal);
    if (gif) blob = await makeGif(blob, Number($('#download-start').value) || 0, signal);
    saveFile(blob, name);
    downloadStatus(`Saved ${name}`);
  } catch (err) {
    if (!signal.aborted) {
      console.error(err);
      downloadStatus('That did not work. Open the video and right click to save it', true);
      $('#download-open').href = file.url;
      $('#download-open').hidden = false;
    }
  }
  showProgress(null);
  downloadButton.disabled = downloadChoice.disabled = false;
}

downloadForm.addEventListener('submit', e => {
  e.preventDefault();
  if (!downloadButton.disabled) findPost($('#download-link').value.trim());
});
downloadChoice.addEventListener('change', renderChoice);
downloadButton.addEventListener('click', downloadPost);

windows.downloader.onopen = () => $('#download-link').focus();
windows.downloader.onclose = () => {
  post.task?.abort();
  downloadStatus('Works with public posts');
};
