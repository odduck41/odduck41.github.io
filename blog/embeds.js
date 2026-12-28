function startTime(value) {
  if (!value) return 0;
  if (/^\d+$/.test(value)) return Number(value);
  const parts = value.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i);
  if (!parts) return 0;
  return Number(parts[1] || 0) * 3600 + Number(parts[2] || 0) * 60 + Number(parts[3] || 0);
}

function provider(raw) {
  if (!raw || !URL.canParse(raw)) return;
  const url = new URL(raw);
  if (!['http:', 'https:'].includes(url.protocol)) return;
  const host = url.hostname.replace(/^(www|m|mobile)\./, '');
  const path = url.pathname;
  const query = url.searchParams;
  const start = startTime(query.get('t') || query.get('start') || url.hash.slice(3));
  if (['youtube.com', 'youtu.be', 'youtube-nocookie.com', 'music.youtube.com'].includes(host)) {
    let id = query.get('v');
    if (host === 'youtu.be') id = path.split('/')[1];
    else if (path !== '/watch') id = path.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1];
    if (/^[\w-]{11}$/.test(id || '')) {
      return { type: 'YouTube', id, start, short: path.startsWith('/shorts/'), src: 'https://www.youtube-nocookie.com/embed/' + id };
    }
  } else if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const id = path.match(/^\/(?:video\/)?(\d+)\/?$/)?.[1];
    if (id) return { type: 'Vimeo', id, start, src: 'https://player.vimeo.com/video/' + id };
  } else if (host === 'x.com' || host === 'twitter.com') {
    const id = path.match(/^\/(?:[\w]+|i\/web)\/status(?:es)?\/(\d+)(?:\/|$)/)?.[1];
    if (id) return { type: 'X', id };
  }
}

let xWidgets;
async function embedX(container, id) {
  // Load the official widget once, only for a feed containing an X post.
  xWidgets ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://platform.twitter.com/widgets.js';
    script.onload = () => resolve(window.twttr?.widgets);
    script.onerror = reject;
    document.head.append(script);
  });
  try {
    const widgets = await xWidgets;
    if (!container.isConnected) return;
    const tweet = await widgets.createTweet(id, container, {
      theme: 'dark', dnt: true, align: 'center', lang: document.documentElement.lang
    });
    if (!tweet) container.remove();
  } catch {
    container.remove(); // The original link stays in the post.
  }
}

function playerURL(frame, seconds, autoplay) {
  const url = new URL(frame.dataset.player);
  if (autoplay) url.searchParams.set('autoplay', '1');
  if (frame.title === 'YouTube') {
    url.searchParams.set('playsinline', '1');
    url.searchParams.set('enablejsapi', '1');
    url.searchParams.set('origin', location.origin);
    if (seconds) url.searchParams.set('start', seconds);
  } else {
    url.searchParams.set('dnt', '1');
    if (seconds) url.hash = 't=' + seconds + 's';
  }
  return url.href;
}

export function addEmbeds(post, message) {
  const links = [...post.querySelectorAll('.blog-text a'), ...message.querySelectorAll('.tgme_widget_message_link_preview')];
  const seen = new Set();
  for (const link of links) {
    if (link.closest('blockquote, .blog-spoiler') || /^\d+:\d{2}(:\d{2})?$/.test(link.textContent.trim())) continue;
    const item = provider(link.getAttribute('href'));
    if (!item) continue;
    const key = item.type + item.id;
    if (seen.has(key)) continue;
    seen.add(key);
    if (item.type === 'X') {
      const container = document.createElement('div');
      post.append(container);
      embedX(container, item.id);
      continue;
    }
    const frame = document.createElement('iframe');
    frame.title = item.type;
    frame.dataset.player = item.src;
    frame.className = item.short ? 'blog-embed short' : 'blog-embed';
    frame.loading = 'lazy';
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
    frame.allowFullscreen = true;
    frame.src = playerURL(frame, item.start, false);
    post.append(frame);
  }
  return seen.size;
}

export function playEmbed(frame, seconds) {
  frame.loading = 'eager';
  frame.src = playerURL(frame, seconds, true);
}

export function pauseEmbeds(root) {
  for (const frame of root.querySelectorAll('iframe[data-player]')) {
    const command = frame.title === 'YouTube'
      ? { event: 'command', func: 'pauseVideo', args: [] }
      : { method: 'pause' };
    frame.contentWindow?.postMessage(JSON.stringify(command), new URL(frame.src).origin);
  }
}
