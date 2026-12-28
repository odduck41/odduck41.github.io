import { commitRecent, lastCheck, recentPosts } from './feed.js';

const interval = 5000;
const motion = { duration: 420, easing: 'cubic-bezier(.22,.75,.25,1)' };

function reconcile(feed, { recent, lowerBound }, render) {
  const animate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const positions = new Map();
  const keep = [];
  const remove = [];
  for (const post of feed.children) {
    const id = post.dataset.id;
    if (Number(id) >= lowerBound && !recent.has(id)) remove.push(post);
    else keep.push(post);
    if (animate && post.getBoundingClientRect().top < innerHeight) positions.set(post, post.offsetTop);
  }

  for (const post of remove) {
    if (!positions.has(post)) {
      post.remove();
      continue;
    }
    post.inert = true;
    post.classList.add('blog-leaving');
    post.style.top = positions.get(post) + 'px';
    post.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateX(100%)', opacity: 0 }], {
      duration: 480, easing: 'ease-in', fill: 'forwards'
    }).onfinish = () => post.remove();
  }

  // Insert only missing rows so active players keep their iframe and playback state.
  let index = 0;
  for (const [id, message] of recent) {
    if (keep[index]?.dataset.id === id) {
      index++;
      continue;
    }
    const post = render(message);
    feed.insertBefore(post, keep[index] || null);
    if (animate) post.animate([{ transform: 'translateX(100%)', opacity: 0 }, { transform: 'none', opacity: 1 }], motion);
  }
  for (const post of keep) {
    if (!positions.has(post)) continue;
    const distance = positions.get(post) - post.offsetTop;
    if (distance) post.animate([{ transform: 'translateY(' + distance + 'px)' }, { transform: 'none' }], motion);
  }
  return keep.length > 0 || recent.size > 0;
}

export function watchFeed(feed, render, canUpdate, updateEnd) {
  let checking = false;
  let attempted = 0;
  let timer;
  const atTop = () => !document.hidden && canUpdate() &&
    (!feed.firstElementChild || feed.firstElementChild.getBoundingClientRect().bottom > 90);

  async function check() {
    if (checking || timer || !atTop()) return;
    const delay = Math.max(lastCheck, attempted) + interval - Date.now();
    if (delay > 0) {
      timer = setTimeout(() => {
        timer = null;
        check();
      }, delay);
      return;
    }
    attempted = Date.now();
    checking = true;
    try {
      const snapshot = await recentPosts(feed.firstElementChild?.dataset.id);
      if (!atTop()) return;
      const hasPosts = reconcile(feed, snapshot, render);
      updateEnd(commitRecent(snapshot), hasPosts);
    } catch (error) {
      // Keep the readable feed intact and try again on the next interval.
      console.warn('Blog update:', error);
    } finally {
      checking = false;
      check();
    }
  }
  document.addEventListener('visibilitychange', check);
  document.addEventListener('sectionchange', () => requestAnimationFrame(check));
  window.addEventListener('scroll', check, { passive: true });
  return check;
}
