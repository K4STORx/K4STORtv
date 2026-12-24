import { writeFile } from 'node:fs/promises';

const PROFILE = 'https://steamcommunity.com/id/K4STOR/?l=english';
const LIVE_COPY = 'https://k4stor.tv/data/steam.json';
const FILE = 'data/steam.json';

const toNumber = text => Number(text.replace(/\D/g, ''));

async function readProfile() {
  const res = await fetch(PROFILE, { signal: AbortSignal.timeout(20000) });
  const html = await res.text();
  const games = html.match(/>\s*Games\s*<\/span>[\s\S]{0,40}?profile_count_link_total">\s*([\d,.]+)/);
  const level = html.match(/friendPlayerLevelNum">\s*(\d+)/);
  if (!games || !level) throw new Error(`Could not read the Steam profile (${res.status})`);
  return { games: toNumber(games[1]), level: toNumber(level[1]), updated: new Date().toISOString() };
}

async function lastPublished() {
  const res = await fetch(LIVE_COPY, { signal: AbortSignal.timeout(20000) });
  const data = await res.json();
  if (!data.games) throw new Error('No earlier copy');
  return data;
}

try {
  const data = await readProfile().catch(err => {
    console.log(`${err.message}, keeping the last numbers`);
    return lastPublished();
  });
  await writeFile(FILE, JSON.stringify(data) + '\n');
  console.log(data);
} catch (err) {
  console.log(`${err.message}, using the copy in the repo`);
}
