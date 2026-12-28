import { username, channelURL, stories, nextBatch } from './feed.js';
import { mediaURL, renderPost } from './post.js';
import { pauseEmbeds } from './embeds.js';
import { setupReplies } from './replies.js';
import { watchFeed } from './live.js';

const blog = document.querySelector('.blog');
const feed = blog.querySelector('#feed');
const end = blog.querySelector('#feed-end');
const loading = blog.querySelector('#loading');
const error = blog.querySelector('#blog-error');
const viewer = blog.querySelector('#media-viewer');
const handle = blog.querySelector('#handle');
const avatar = blog.querySelector('#stories');
const photo = avatar.querySelector('img');
const channel = blog.querySelector('#channel');
handle.href = channelURL;
handle.textContent = '@' + username;
channel.textContent = username;

function updateStories() {
  const remaining = Date.parse(stories.expires) - Date.now();
  const active = Boolean(stories.id && remaining > 0);
  const archive = stories.album ? '/a/' + stories.album : '?profile';
  avatar.href = channelURL + (active ? '/s/' + stories.id : archive);
  avatar.classList.toggle('active', active);
  const ru = document.documentElement.lang === 'ru';
  let title = ru ? 'Профиль канала' : 'Channel profile';
  if (stories.album) title = ru ? 'Архив историй' : 'Story archive';
  if (active) title = ru ? 'Смотреть историю' : 'View story';
  avatar.title = title;
  avatar.setAttribute('aria-label', title);
}
updateStories();
if (stories.id && Date.parse(stories.expires) > Date.now()) {
  setTimeout(updateStories, Date.parse(stories.expires) - Date.now() + 1);
}
document.addEventListener('sitelanguagechange', updateStories);
photo.onerror = () => {
  photo.hidden = true;
  avatar.dataset.initial = [...channel.textContent][0].toUpperCase();
};

function pauseOthers(current) {
  if (current?.matches('.blog-loop')) return;
  pauseEmbeds(blog);
  for (const video of blog.querySelectorAll('video')) {
    if (!video.matches('.blog-loop') && video !== current && !video.paused) video.pause();
  }
}

function expand({ poster }) {
  pauseOthers();
  const media = document.createElement('img');
  media.addEventListener('error', () => {
    const notice = document.createElement('p');
    notice.textContent = document.documentElement.lang === 'ru'
      ? 'Оригинал доступен по ссылке в дате поста.'
      : 'Open the original using the post date.';
    media.replaceWith(notice);
  }, { once: true });
  media.alt = '';
  media.src = poster;
  viewer.append(media);
  viewer.showModal();
}

viewer.addEventListener('click', event => {
  if (event.target === viewer || event.target.matches('button, img')) viewer.close();
});
viewer.addEventListener('close', () => {
  viewer.querySelector('img, p')?.remove();
  check();
});
blog.addEventListener('play', event => pauseOthers(event.target), true);
document.addEventListener('sectionchange', () => {
  if (blog.hidden) {
    viewer.close();
    pauseOthers();
  }
});

let loadingBatch;
let ready = false;
const render = message => renderPost(message, expand);
const observer = new IntersectionObserver(entries => {
  if (entries.some(entry => entry.isIntersecting) && !blog.hidden && error.hidden) load();
}, { rootMargin: '600px 0px' });

function updateEnd(more, hasPosts) {
  blog.querySelector('#empty').hidden = hasPosts;
  end.hidden = !more && hasPosts;
  if (more) observer.observe(end);
  else observer.disconnect();
}

function load() {
  if (end.hidden) return Promise.resolve(false);
  loadingBatch ??= appendBatch().finally(() => {
    loadingBatch = null;
    check();
  });
  return loadingBatch;
}

async function appendBatch() {
  observer.disconnect();
  error.hidden = true;
  loading.hidden = false;
  feed.setAttribute('aria-busy', 'true');
  try {
    const first = !feed.childElementCount;
    const { profile, messages, more } = await nextBatch(first ? 20 : 10);
    if (first) {
      channel.textContent = profile.title;
      photo.src = mediaURL(profile.avatar) || 'https://t.me/i/userpic/160/' + username + '.jpg';
    }
    for (const message of messages) feed.append(render(message));
    updateEnd(more, Boolean(feed.childElementCount));
    ready = true;
    return messages.length > 0;
  } catch (reason) {
    console.error('Blog:', reason);
    error.hidden = false;
    return false;
  } finally {
    feed.setAttribute('aria-busy', 'false');
    loading.hidden = true;
  }
}

error.querySelector('button').addEventListener('click', load);
setupReplies(feed, load);
const check = watchFeed(feed, render, () => ready && !blog.hidden && !viewer.open && !loadingBatch, updateEnd);
load();
