/* Homepage highlight: explicitly opt in to audio on this video only. */
(() => {
  'use strict';
  const video = document.getElementById('venom-highlight-video');
  const button = document.getElementById('venom-highlight-mute');
  if (!video || !button) return;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  video.defaultMuted = true;
  video.muted = true;
  video.volume = 0.25;
  video.loop = true;
  video.playsInline = true;

  const soundOff = () => video.muted || video.volume === 0;
  function sync() {
    const off = soundOff();
    button.textContent = off ? 'Tap for sound' : 'Mute sound';
    button.setAttribute('aria-label', off ? 'Enable highlight video sound' : 'Mute highlight video sound');
    button.setAttribute('aria-pressed', String(!off));
  }
  let request = 0;
  button.addEventListener('click', () => {
    const attempt = ++request;
    if (!soundOff()) {
      video.muted = true;
      sync();
      return;
    }
    video.muted = false;
    if (video.volume === 0) video.volume = 0.25;
    sync();
    // A direct tap supplies browser user activation and plays the same video.
    video.play().catch(() => {
      if (attempt !== request) return;
      video.muted = true;
      sync();
      if (!reducedMotion) video.play().catch(() => {});
    });
  });
  video.addEventListener('volumechange', sync);
  button.hidden = false;
  sync();

  if (reducedMotion) {
    video.autoplay = false;
    video.pause();
  } else {
    video.play().catch(() => {});
    // Mobile browsers can defer muted autoplay until the video becomes visible.
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        observer.disconnect();
        if (video.paused) video.play().catch(() => {});
      }, { threshold: 0.1 });
      observer.observe(video);
    }
  }
  window.addEventListener('pagehide', () => {
    request++;
    video.muted = true;
    video.pause();
    sync();
  });
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    video.muted = true;
    if (!reducedMotion) video.play().catch(() => {});
    sync();
  });
})();
