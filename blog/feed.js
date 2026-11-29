// Публичный username канала, без @.
const username = 'notes_suddeus';
const url = 'https://t.me/' + username;
const channel = document.querySelector('#channel');
channel.href = url;
channel.textContent = '@' + username;
const more = document.querySelector('#more');
const feed = document.querySelector('#feed');
const error = document.querySelector('#blog-error');
let cursor = '';
let pending = [];
let ended = false;
const seen = new Set();

async function load() {
  more.disabled = true;
  error.hidden = true;
  try {
    while (pending.length < 10 && !ended) {
      const response = await fetch('https://proxy.cors.dev/https://t.me/s/' + username + cursor, {credentials: 'omit', cache: 'no-store'});
      if (!response.ok) throw Error(response.status);
      const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
      if (!doc.querySelector('.tgme_channel_history')) throw Error('Preview unavailable');
      channel.textContent = doc.querySelector('.tgme_channel_info_header_title')?.textContent.trim() || username;
      for (const msg of [...doc.querySelectorAll('.tgme_widget_message[data-post]')].reverse()) {
        const [owner, id] = msg.dataset.post.split('/');
        if (owner.toLowerCase() === username.toLowerCase() && /^\d+$/.test(id) && !seen.has(id)) {
          seen.add(id);
          pending.push(id);
        }
      }
      const before = doc.querySelector('.js-messages_more[data-before]')?.dataset.before;
      const next = '?before=' + before;
      ended = !/^\d+$/.test(before) || next === cursor;
      cursor = next;
    }
    for (const id of pending.splice(0, 10)) {
      const post = document.createElement('article');
      const widget = document.createElement('script');
      widget.async = true;
      widget.src = 'https://telegram.org/js/telegram-widget.js?22';
      widget.dataset.telegramPost = username + '/' + id;
      widget.dataset.width = '100%';
      widget.dataset.dark = '1';
      post.append(widget);
      feed.append(post);
    }
  } catch {
    error.hidden = false;
  } finally {
    more.disabled = false;
    more.hidden = ended && !pending.length;
  }
}
more.addEventListener('click', load);
load();
