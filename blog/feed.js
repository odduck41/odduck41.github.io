// Публичный username канала, без @.
export const username = 'FuckingRocketScience';

// Необязательно. Telegram не перечисляет истории в публичной ленте.
// Для t.me/<канал>/s/42 укажите id: 42 и expires: '2027-01-01T18:00:00+03:00'.
// Для публичного альбома t.me/<канал>/a/5 укажите album: 5.
export const stories = { id: null, expires: '', album: null };

// Прямые ссылки на видео, для которых Telegram публикует только обложку.
// Пример записи: 6989: 'https://example.org/video.mp4'
export const videoSources = {};

export const channelURL = 'https://t.me/' + username;
const pending = [];
const seen = new Set();
let before = '';
let finished = false;
let inFlight;
let profile;

async function telegram(path) {
  const response = await fetch('https://proxy.cors.dev/https://t.me/' + path, {
    credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(18000)
  });
  if (!response.ok) throw Error('Telegram preview: ' + response.status);
  return response;
}

const emojiColors = new Map();
export function usesTextColor(id) {
  if (!emojiColors.has(id)) {
    const result = telegram('i/emoji/' + id + '.json')
      .then(response => response.json())
      .then(data => Boolean(data.text_color))
      .catch(() => false);
    emojiColors.set(id, result);
  }
  return emojiColors.get(id);
}

async function preview(path) {
  const response = await telegram(path);
  // A template keeps scripts, images and videos inert. Only selected fields are rendered.
  const template = document.createElement('template');
  template.innerHTML = await response.text();
  return template.content;
}

export async function embeddedPost(path) {
  if (!/^[a-z0-9_]+\/\d+$/i.test(path)) return null;
  const page = await preview(path + '?embed=1&mode=tme');
  return page.querySelector('.tgme_widget_message[data-post]');
}

export function postId(message) {
  return message.dataset.post.split('/')[1];
}

export let lastCheck = 0;

async function readPage(cursor) {
  const query = cursor ? '?before=' + cursor : '?_=' + Date.now();
  const page = await preview('s/' + username + query);
  const history = page.querySelector('.tgme_channel_history');
  if (!history) throw Error('Channel preview unavailable');
  const title = page.querySelector('.tgme_channel_info_header_title')?.textContent.trim();
  const messages = [];
  for (const message of [...history.querySelectorAll('.tgme_widget_message[data-post]')].reverse()) {
    const [owner, id] = message.dataset.post.split('/');
    if (owner.toLowerCase() !== username.toLowerCase() || !/^\d+$/.test(id)) continue;
    message.remove();
    messages.push(message);
  }
  if (!messages.length && (!title || history.querySelector('[data-post]'))) throw Error('Invalid preview');
  if (!cursor) lastCheck = Date.now();
  profile ??= { title: title || username, avatar: page.querySelector('.tgme_channel_info_header img')?.getAttribute('src') };
  const next = history.querySelector('.js-messages_more[data-before]')?.dataset.before;
  const hasMore = /^\d+$/.test(next) && (!cursor || Number(next) < Number(cursor));
  return { messages, next: hasMore ? next : '' };
}

async function fill(count) {
  while (!finished && pending.length < count) {
    const { messages, next } = await readPage(before);
    for (const message of messages) {
      const id = postId(message);
      if (seen.has(id)) continue;
      seen.add(id);
      pending.push(message);
    }
    before = next;
    finished = !next;
  }
}

export function preload(count = 20) {
  inFlight ??= fill(count).finally(() => { inFlight = null; });
  return inFlight;
}

export async function nextBatch(count) {
  await preload(count);
  return { profile, messages: pending.splice(0, count), more: pending.length > 0 || !finished };
}

// Follow the new pages back to the old head after a long absence. A post that
// merely fell below Telegram's latest window must never be treated as deleted.
export async function recentPosts(head) {
  const recent = new Map();
  let cursor = '';
  do {
    const { messages, next } = await readPage(cursor);
    for (const message of messages) recent.set(postId(message), message);
    cursor = next;
  } while (cursor && head && Number(cursor) > Number(head));
  return { recent, lowerBound: Number(cursor) };
}

// A refreshed page can include older items still queued for infinite scroll.
export function commitRecent({ recent, lowerBound }) {
  for (const id of recent.keys()) seen.add(id);
  while (pending.length && Number(postId(pending[0])) >= lowerBound) pending.shift();
  if (!lowerBound || Number(before) > lowerBound) {
    before = String(lowerBound);
    finished = !lowerBound;
  }
  return pending.length > 0 || !finished;
}
