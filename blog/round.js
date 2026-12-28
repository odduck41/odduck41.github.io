function clock(seconds) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}

function labels(player) {
  const ru = document.documentElement.lang === 'ru';
  const playing = player.classList.contains('playing');
  const play = ru ? 'Воспроизвести кружочек' : 'Play video message';
  const pause = ru ? 'Приостановить кружочек' : 'Pause video message';
  player.querySelector('button').setAttribute('aria-label', playing ? pause : play);
  player.querySelector('[role="slider"]').setAttribute('aria-label', ru ? 'Перемотка' : 'Seek');
}

document.addEventListener('sitelanguagechange', () => {
  document.querySelectorAll('.blog-round').forEach(labels);
});

export function roundVideo({ src, poster, duration = '', onError }) {
  const player = document.createElement('div');
  player.className = 'blog-round';
  player.innerHTML = `
    <video playsinline></video>
    <div class="blog-round-ring" role="slider" tabindex="0" aria-valuemin="0" aria-valuemax="100"></div>
    <button type="button"></button>
    <span class="blog-round-time" aria-hidden="true"></span>`;
  const video = player.querySelector('video');
  const ring = player.querySelector('.blog-round-ring');
  const toggle = player.querySelector('button');
  const time = player.querySelector('.blog-round-time');
  const estimate = duration.split(':').reduce((seconds, part) => seconds * 60 + Number(part), 0);
  let pendingSeek = null;
  let pointer = null;
  let frame;
  let rewind;

  function draw() {
    const total = video.duration || estimate;
    const fraction = pendingSeek ?? (total ? video.currentTime / total : 0);
    ring.style.setProperty('--blog-round-angle', fraction + 'turn');
    const percent = String(Math.round(fraction * 100));
    if (ring.getAttribute('aria-valuenow') !== percent) ring.setAttribute('aria-valuenow', percent);
    if (!total) return;
    const position = clock(fraction * total) + ' / ' + clock(total);
    const caption = fraction || !video.paused ? position : clock(total);
    if (time.textContent !== caption) {
      ring.setAttribute('aria-valuetext', position);
      time.textContent = caption;
    }
  }

  function animate() {
    draw();
    if (!video.paused) frame = requestAnimationFrame(animate);
  }

  function playbackChanged() {
    if (!video.paused) rewind?.cancel();
    player.classList.toggle('playing', !video.paused);
    labels(player);
    cancelAnimationFrame(frame);
    animate();
  }

  function seek(fraction) {
    rewind?.cancel();
    fraction = Math.max(0, Math.min(1, fraction));
    if (video.readyState >= 1 && Number.isFinite(video.duration)) {
      video.currentTime = fraction * video.duration;
      pendingSeek = null;
    } else {
      // A user can drag the ring before the first play, while only the poster is loaded.
      pendingSeek = fraction;
      video.preload = 'metadata';
    }
    draw();
  }

  function drag(event) {
    if (pointer !== event.pointerId) return;
    const bounds = ring.getBoundingClientRect();
    const x = event.clientX - bounds.left - bounds.width / 2;
    const y = event.clientY - bounds.top - bounds.height / 2;
    const turns = Math.atan2(x, -y) / (Math.PI * 2);
    seek(turns < 0 ? turns + 1 : turns);
  }

  ring.addEventListener('pointerdown', event => {
    if (event.button !== 0 || pointer !== null) return;
    pointer = event.pointerId;
    ring.setPointerCapture(pointer);
    drag(event);
  });
  ring.addEventListener('pointermove', drag);
  ring.addEventListener('lostpointercapture', () => { pointer = null; });
  ring.addEventListener('keydown', event => {
    const step = 1 / (video.duration || estimate || 20);
    const current = pendingSeek ?? video.currentTime * step;
    const positions = {
      Home: 0, End: 1,
      ArrowLeft: current - step, ArrowRight: current + step,
      ArrowDown: current - step, ArrowUp: current + step
    };
    if (!Object.hasOwn(positions, event.key)) return;
    event.preventDefault();
    seek(positions[event.key]);
  });
  toggle.addEventListener('click', () => {
    if (video.paused) video.play().catch(playbackChanged);
    else video.pause();
  });
  video.addEventListener('loadedmetadata', () => {
    if (pendingSeek !== null) seek(pendingSeek);
    else draw();
  });
  video.addEventListener('play', playbackChanged);
  video.addEventListener('pause', playbackChanged);
  video.addEventListener('ended', () => {
    pendingSeek = null;
    video.currentTime = 0;
    draw();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      rewind = ring.animate({ '--blog-round-angle': ['1turn', '.5turn', '0turn'] },
        { duration: 380, easing: 'ease-in-out' });
    }
  });
  video.addEventListener('seeked', draw);
  video.addEventListener('error', () => {
    cancelAnimationFrame(frame);
    onError?.();
  }, { once: true });
  video.preload = poster ? 'none' : 'metadata';
  if (poster) video.poster = poster;
  video.src = src;
  labels(player);
  draw();
  return player;
}
