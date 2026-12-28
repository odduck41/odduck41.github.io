let player;

function loadPlayer() {
  if (!player) {
    player = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/lottie-web@5.13.0/build/player/lottie_light.min.js';
      script.crossOrigin = 'anonymous';
      script.integrity = 'sha384-Gr3FGWSrOz4fzm9bvrWwhuQH87JMUCLlOTaHhpddbnlHHWCZPxMeQ3KUPsomzIii';
      script.onload = () => resolve(window.lottie);
      script.onerror = reject;
      document.head.append(script);
    }).catch(error => {
      player = null;
      throw error;
    });
  }
  return player;
}

async function readSticker(url, signal) {
  const response = await fetch(url, { signal, credentials: 'omit' });
  if (!response.ok) throw Error('Sticker: ' + response.status);
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).json();
}

class BlogSticker extends HTMLElement {
  async connectedCallback() {
    const controller = this.controller = new AbortController();
    try {
      const [lottie, animationData] = await Promise.all([
        loadPlayer(), readSticker(this.src, controller.signal)
      ]);
      if (controller.signal.aborted) return;
      this.animation = lottie.loadAnimation({
        container: this, renderer: 'svg', animationData, autoplay: true, loop: true
      });
    } catch (error) {
      if (!controller.signal.aborted) this.replaceWith(this.fallback());
    }
  }

  disconnectedCallback() {
    this.controller.abort();
    this.animation?.destroy();
  }
}

customElements.define('blog-sticker', BlogSticker);
