import { username, channelURL } from './feed.js';
import { playEmbed, pauseEmbeds } from './embeds.js';

export function localId(href) {
  if (!href) return '';
  const match = href.match(/^https?:\/\/(?:t\.me|telegram\.me)\/(?:s\/)?([\w]+)\/(\d+)(?:[/?#]|$)/i);
  return match?.[1].toLowerCase() === username.toLowerCase() ? match[2] : '';
}

const timePattern = /(?<![\d:])(?:\d{1,3}:)?\d{1,2}:[0-5]\d(?![\d:])/g;
const playable = '.blog-embed, .blog-video, .blog-round';

function timeLink(value, id) {
  const seconds = value.split(':').reduce((total, part) => total * 60 + Number(part), 0);
  const link = document.createElement('a');
  link.className = 'blog-timecode';
  link.textContent = value;
  link.dataset.reply = id;
  link.dataset.seconds = seconds;
  link.href = channelURL + '/' + id + '?t=' + seconds;
  return link;
}

export function linkTimestamps(post, replyId) {
  const body = post.querySelector('.blog-text');
  const target = replyId || (post.querySelector(playable) && post.dataset.id);
  if (!target || !body.textContent.includes(':')) return;
  // A time can arrive as plain text, formatted text, or a Telegram timestamp link.
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    if (node.parentElement.closest('code, pre, blockquote, button')) continue;
    const anchor = node.parentElement.closest('a');
    const parts = [];
    let start = 0;
    for (const match of node.data.matchAll(timePattern)) {
      if (anchor && anchor.textContent.trim() !== match[0]) continue;
      const fields = match[0].split(':');
      if (fields.length === 3 && Number(fields[1]) > 59) continue;
      parts.push(node.data.slice(start, match.index), timeLink(match[0], target));
      start = match.index + match[0].length;
    }
    if (parts.length) (anchor || node).replaceWith(...parts, node.data.slice(start));
  }
}

function startAt(post, seconds) {
  const player = post.querySelector(playable);
  if (!player) return;
  pauseEmbeds(post.closest('#feed'));
  if (player.matches('.blog-embed')) {
    playEmbed(player, seconds);
    return player;
  }
  const video = player.matches('video') ? player : player.querySelector('video');
  video.currentTime = seconds;
  video.play().catch(() => {}); // Native controls remain available.
  return player;
}

export function setupReplies(feed, load) {
  let request = 0;
  document.addEventListener('sectionchange', () => { request++; });
  feed.addEventListener('click', async event => {
    const link = event.target.closest('a[data-reply]');
    if (!link || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const current = ++request;
    const id = link.dataset.reply;
    if (link.nextElementSibling?.classList.contains('blog-original')) link.nextElementSibling.remove();
    const find = () => feed.querySelector('#post-' + id + ', [data-album~="' + id + '"]');
    let post = find();
    link.setAttribute('aria-busy', 'true');
    try {
      while (!post && Number(feed.lastElementChild?.dataset.id) > Number(id)) {
        const appended = await load();
        if (request !== current || !link.isConnected) return;
        if (!appended) break;
        post = find();
      }
      if (!post) {
        // Preserve a usable path when a message is deleted or missing from the public preview.
        const fallback = document.createElement('a');
        fallback.href = link.href;
        fallback.target = '_blank';
        fallback.rel = 'noopener noreferrer';
        fallback.className = 'blog-original';
        fallback.dataset.ru = 'Открыть в Telegram';
        fallback.dataset.en = 'Open in Telegram';
        fallback.textContent = document.documentElement.lang === 'ru' ? fallback.dataset.ru : fallback.dataset.en;
        link.after(fallback);
        fallback.focus();
        return;
      }
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const seconds = link.dataset.seconds;
      const player = seconds !== undefined && startAt(post, Number(seconds));
      if (!document.querySelector('#media-viewer[open]')) post.focus({ preventScroll: true });
      (player || post).scrollIntoView({ behavior: reduced ? 'instant' : 'smooth', block: player ? 'center' : 'start' });
      post.animate([{ backgroundColor: '#ffffff20' }, { backgroundColor: 'transparent' }],
        { duration: reduced ? 0 : 1300, delay: 320 });
    } finally {
      link.removeAttribute('aria-busy');
    }
  });
}
