import './sticker.js';
import { channelURL, embeddedPost, postId, usesTextColor, videoSources } from './feed.js';
import { roundVideo } from './round.js';
import { addEmbeds } from './embeds.js';
import { localId, linkTimestamps } from './replies.js';

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function label(en, ru) {
  const node = element('span', '', document.documentElement.lang === 'ru' ? ru : en);
  node.dataset.en = en;
  node.dataset.ru = ru;
  return node;
}

function webURL(raw) {
  if (!raw) return '';
  try {
    const url = new URL(raw, 'https://t.me/');
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href;
  } catch {}
  return '';
}

export function mediaURL(raw) {
  const url = webURL(raw);
  if (!url) return '';
  const { protocol, hostname } = new URL(url);
  return protocol === 'https:' && /(^|\.)(telesco\.pe|telegram\.org|t\.me|telegram-cdn\.org)$/.test(hostname) ? url : '';
}

function background(node) {
  const value = node?.style.backgroundImage;
  return mediaURL(value?.match(/^url\(["']?([^"')]+)["']?\)$/)?.[1]);
}

function link(href, className) {
  const node = element('a', className);
  node.href = href;
  node.target = '_blank';
  node.rel = 'noopener noreferrer';
  return node;
}

function image(src, alt = '') {
  const img = element('img');
  img.alt = alt;
  img.loading = 'lazy';
  img.src = src;
  return img;
}

// Rebuild formatting without copying attributes, event handlers or remote HTML.
const formats = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'DEL', 'BR', 'CODE', 'PRE', 'BLOCKQUOTE']);
function copyText(source, target) {
  for (const child of source.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      target.append(child.data);
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE || child.matches('script,style,.copyonly')) continue;
    if (child.matches('tg-emoji, i.emoji')) {
      const id = child.getAttribute('emoji-id');
      const custom = /^\d+$/.test(id);
      const src = custom ? 'https://t.me/i/emoji/' + id + '.webp' : background(child);
      if (src) {
        const emoji = image(src, child.textContent);
        emoji.className = 'blog-emoji';
        emoji.onerror = () => emoji.replaceWith(emoji.alt);
        if (custom) emoji.onload = async () => {
          if (await usesTextColor(id)) emoji.classList.add('monochrome');
        };
        target.append(emoji);
      } else target.append(child.textContent);
      continue;
    }
    let node;
    if (child.tagName === 'A') {
      const href = webURL(child.getAttribute('href'));
      if (href) node = link(href);
    } else if (child.matches('tg-spoiler,.tg-spoiler')) {
      node = element('button', 'blog-spoiler');
      node.onclick = () => node.replaceWith(...node.childNodes);
    } else if (formats.has(child.tagName)) {
      node = element(child.localName);
    }
    if (node) target.append(node);
    copyText(child, node || target);
  }
}

// Some forwards have an empty header but end with a named channel signature.
function subscriptionSignature(message) {
  const body = message.querySelector('.js-message_text');
  const anchor = body?.querySelectorAll('a[href]');
  const last = anchor?.[anchor.length - 1];
  if (!last || !body.textContent.trim().endsWith(last.textContent.trim())) return;
  const href = webURL(last.getAttribute('href'));
  if (!/^https:\/\/t\.me\/[a-z0-9_]+\/?$/i.test(href)) return;
  const match = last.textContent.trim().match(/^(?:подпишитесь на|подписаться на|subscribe to|follow)\s+(.+)$/i);
  if (match) return { href, name: match[1] };
}

function forwardInfo(message) {
  const source = message?.querySelector('.tgme_widget_message_forwarded_from_name');
  if (!source) return null;
  const direct = webURL(source.getAttribute('href'));
  const titleText = source.textContent.trim();
  const signature = !direct && !titleText && subscriptionSignature(message);
  const href = direct || signature?.href || '';
  const match = href.match(/^https:\/\/t\.me\/([a-z0-9_]+)(?:\/(\d+))?/i);
  const name = titleText || signature?.name || match?.[1];
  const row = element('div', 'blog-forward');
  if (name) {
    const avatar = element('span', 'blog-source-avatar', [...name][0]);
    avatar.setAttribute('aria-hidden', 'true');
    if (match) {
      const photo = image('https://t.me/i/userpic/160/' + match[1] + '.jpg');
      photo.onerror = () => photo.remove();
      avatar.append(photo);
    }
    const title = href ? link(href) : element('strong');
    title.append(avatar, name);
    row.append(label('Forwarded from', 'Переслано из'), title);
  } else row.append(label('Forwarded message', 'Пересланное сообщение'));
  return { row, name, signature, path: match?.[2] && match[1] + '/' + match[2] };
}

function pollResults(message, poll) {
  const results = element('section', 'blog-poll');
  const question = element('h2');
  copyText(poll.querySelector('.tgme_widget_message_poll_question') || poll, question);
  results.append(question);
  for (const option of poll.querySelectorAll('.tgme_widget_message_poll_option')) {
    const row = element('div', 'blog-option');
    const name = element('span');
    const text = option.querySelector('.tgme_widget_message_poll_option_text');
    if (text) copyText(text, name);
    const percent = option.querySelector('.tgme_widget_message_poll_option_percent')?.textContent.trim();
    row.append(name, element('strong', '', percent || '—'));
    if (percent) {
      const bar = element('div', 'blog-bar');
      bar.style.setProperty('--percent', Math.min(100, Math.max(0, parseFloat(percent) || 0)) + '%');
      row.append(bar);
    }
    results.append(row);
  }
  const voters = message.querySelector('.tgme_widget_message_voters')?.textContent.trim();
  if (voters) results.append(label('Voters · ' + voters, 'Участников · ' + voters));
  return results;
}

const stickerSelector = '.tgme_widget_message_sticker_wrap, .tgme_widget_message_sticker';
const mediaSelector = stickerSelector + ', .tgme_widget_message_photo_wrap, .tgme_widget_message_video_player, .tgme_widget_message_roundvideo_player';
function videoURL(wrapper) {
  const video = wrapper?.matches('video') ? wrapper : wrapper?.querySelector('video:not(.blured)');
  return mediaURL(video?.getAttribute('src') || video?.querySelector('source')?.getAttribute('src'));
}

function previewButton(poster, open, wrapper) {
  const button = element('button', 'blog-preview');
  button.type = 'button';
  const description = label('Expand image', 'Увеличить изображение');
  description.className = 'blog-visually-hidden';
  button.append(description);
  if (poster) {
    const thumbnail = image(poster);
    // Telegram reserves height as a percentage of the width in its public preview.
    const sizing = wrapper?.querySelector('.tgme_widget_message_photo, .tgme_widget_message_video_wrap');
    const padding = sizing?.style.paddingTop;
    if (padding?.endsWith('%') && parseFloat(padding) > 0) {
      thumbnail.style.aspectRatio = 'auto 100 / ' + parseFloat(padding);
    }
    button.append(thumbnail);
  }
  button.onclick = () => open({ poster });
  return button;
}

function unavailable(poster, duration, open, wrapper) {
  const box = element('div', 'blog-unavailable');
  if (poster) box.append(previewButton(poster, open, wrapper));
  const detail = duration ? duration + ' · ' : '';
  box.append(label(detail + 'Media available via the date above', detail + 'Медиа по ссылке в дате выше'));
  return box;
}

function mediaItem(wrapper, src, open) {
  const sticker = wrapper.matches(stickerSelector);
  if (sticker && !src) {
    const source = wrapper.querySelector('source[type="application/x-tgsticker"]');
    const tgs = mediaURL(source?.getAttribute('srcset')?.split(/\s+/)[0]);
    if (tgs) {
      const animation = element('blog-sticker', 'blog-loop blog-sticker');
      animation.src = tgs;
      animation.fallback = () => unavailable('', '', open);
      return animation;
    }
    const img = wrapper.querySelector('img, .tgme_widget_message_sticker') || wrapper;
    const url = mediaURL(img.getAttribute('src')) || background(img) || background(wrapper);
    if (!url) return unavailable('', '', open);
    const preview = image(url);
    preview.className = 'blog-loop blog-sticker';
    return preview;
  }
  if (wrapper.matches('.tgme_widget_message_photo_wrap')) {
    const photo = background(wrapper);
    return photo ? previewButton(photo, open, wrapper) : unavailable('', '', open);
  }
  const poster = background(wrapper.querySelector('.tgme_widget_message_video_thumb, .tgme_widget_message_roundvideo_thumb'));
  const duration = wrapper.querySelector('.message_video_duration, .tgme_widget_message_roundvideo_duration')?.textContent.trim();
  if (!src) return unavailable(poster, duration, open, wrapper);
  if (wrapper.matches('.tgme_widget_message_roundvideo_player')) {
    const player = roundVideo({ src, poster, duration, onError: () => player.replaceWith(unavailable(poster, duration, open)) });
    return player;
  }
  const loop = sticker || !!wrapper.querySelector('video[loop]:not(.blured)') || /^gif$/i.test(duration);
  const video = element('video', loop ? 'blog-loop' : 'blog-video');
  if (loop) {
    if (sticker) video.classList.add('blog-sticker');
    video.muted = video.defaultMuted = true;
    video.autoplay = video.loop = true;
    video.disablePictureInPicture = true;
    video.disableRemotePlayback = true;
    video.tabIndex = -1;
  } else video.controls = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.setAttribute('loading', 'lazy');
  if (poster) video.poster = poster;
  const padding = wrapper.querySelector('.tgme_widget_message_video_wrap')?.style.paddingTop;
  if (padding?.endsWith('%') && parseFloat(padding) > 0) {
    video.style.aspectRatio = 'auto 100 / ' + parseFloat(padding);
  }
  // Prefer the decoded frame over Telegram's low-resolution thumbnail.
  video.onloadeddata = () => video.removeAttribute('poster');
  video.onerror = () => video.replaceWith(unavailable(poster, duration, open, wrapper));
  video.src = src;
  return video;
}

function addMedia(post, message, id, open, forwarded) {
  const wrappers = [...message.querySelectorAll(mediaSelector)]
    .filter(node => !node.parentElement?.closest(mediaSelector));
  const gallery = element('div', 'blog-media');
  if (wrappers.length) post.append(gallery);
  let alternate;
  function loadAlternate() {
    alternate ??= embeddedPost(message.dataset.post).catch(() => null);
    return alternate;
  }
  // Telegram sometimes omits the source or video on a channel page but includes it in the embed.
  if (forwarded && (!forwarded.name || forwarded.signature)) {
    loadAlternate().then(other => {
      const source = forwardInfo(other);
      if (source?.name && !source.signature) forwarded.row.replaceWith(source.row);
    });
  }
  wrappers.forEach((wrapper, index) => {
    const photo = wrapper.matches('.tgme_widget_message_photo_wrap');
    const src = (wrappers.length === 1 && videoSources[id]) || videoURL(wrapper);
    const item = mediaItem(wrapper, src, open);
    gallery.append(item);
    if (photo || src) return;
    loadAlternate().then(async other => {
      let direct = videoURL(other?.querySelectorAll(mediaSelector)[index]);
      const source = forwarded?.path || forwardInfo(other)?.path;
      if (!direct && source && source !== message.dataset.post) {
        const original = await embeddedPost(source);
        direct = videoURL(original?.querySelectorAll(mediaSelector)[index]);
      }
      if (direct) item.replaceWith(mediaItem(wrapper, direct, open));
    }).catch(() => {}); // The public thumbnail is already in place.
  });
  return wrappers.length;
}

export function renderPost(message, open) {
  const id = postId(message);
  const post = element('article');
  post.id = 'post-' + id;
  post.dataset.id = id;
  post.tabIndex = -1;
  const album = [...message.querySelectorAll('.grouped_media_wrap[href]')];
  if (album.length) post.dataset.album = album.map(item => localId(item.getAttribute('href'))).join(' ');
  const date = link(channelURL + '/' + id, 'blog-date');
  const timestamp = message.querySelector('.tgme_widget_message_date time')?.dateTime;
  const instant = new Date(timestamp);
  if (Number.isFinite(instant.getTime())) {
    const time = element('time');
    time.dateTime = timestamp;
    const options = { day: 'numeric', month: 'long', year: 'numeric' };
    const hours = instant.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const format = locale => instant.toLocaleDateString(locale, options) + ' · ' + hours;
    time.append(label(format('en-GB'), format('ru-RU')));
    date.append(time);
  } else date.append('#' + id);
  post.append(date);
  const forwarded = forwardInfo(message);
  if (forwarded) post.append(forwarded.row);
  const reply = message.querySelector('.tgme_widget_message_reply');
  const href = webURL(reply?.getAttribute('href'));
  const replyId = localId(href);
  if (reply) {
    const quote = href ? link(href, 'blog-reply') : element('blockquote', 'blog-reply');
    if (replyId) quote.dataset.reply = replyId;
    const author = reply.querySelector('.tgme_widget_message_author_name')?.textContent.trim();
    if (author) quote.append(element('strong', '', author));
    const excerpt = reply.querySelector('.js-message_reply_text')?.textContent.trim();
    quote.append(excerpt ? element('div', '', excerpt) : label('Original message', 'Исходное сообщение'));
    post.append(quote);
  }
  const mediaCount = addMedia(post, message, id, open, forwarded);
  const poll = message.querySelector('.tgme_widget_message_poll');
  if (poll) post.append(pollResults(message, poll));
  const text = message.querySelector('.js-message_text');
  if (text) {
    const body = element('div', 'blog-text');
    body.dir = 'auto';
    copyText(text, body);
    post.append(body);
  }
  const embeds = addEmbeds(post, message);
  if (text) linkTimestamps(post, replyId);
  if (!text && !mediaCount && !poll && !embeds) post.append(unavailable('', '', open));
  const footer = element('footer');
  const signature = message.querySelector('.tgme_widget_message_from_author');
  const author = signature?.textContent.trim();
  for (const reaction of message.querySelectorAll('.tgme_reaction')) {
    const item = element('span', 'blog-reaction');
    copyText(reaction, item);
    footer.append(item);
  }
  if (author) {
    const anchor = signature.closest('a[href]') || signature.querySelector('a[href]');
    const profile = webURL(anchor?.getAttribute('href'));
    const name = /^https:\/\/(?:t\.me|telegram\.me)\/[\w]+\/?(?:\?profile)?$/i.test(profile)
      ? link(profile, 'blog-signature') : element('span', 'blog-signature');
    name.textContent = author;
    footer.append(name);
  }
  if (footer.childElementCount) post.append(footer);
  return post;
}
