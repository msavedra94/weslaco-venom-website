/* Homepage highlight: muted autoplay, explicit sound, and a visible playback fallback. */
(() => {
  'use strict';
  const video = document.getElementById('venom-highlight-video');
  const sound = document.getElementById('venom-highlight-mute');
  const play = document.getElementById('venom-highlight-play');
  if (!video || !sound || !play) return;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  video.defaultMuted = true;
  video.muted = true;
  video.volume = 0.25;
  video.loop = true;
  video.playsInline = true;
  if (reducedMotion) video.autoplay = false;

  let visible = false, retryUsed = false, manualPause = false;
  let playingRequest = 0, pending = false, stalled = false, leaving = false;
  let lastTime = video.currentTime, lastProgress = performance.now();
  let lastNativeInteraction = -Infinity, suppressPause = false;
  const watchesFrames = typeof video.requestVideoFrameCallback === 'function';
  let lastFrame = performance.now();

  function syncSound() {
    const off = video.muted || video.volume === 0;
    sound.textContent = off ? 'Tap for sound' : 'Mute sound';
    sound.setAttribute('aria-label', off ? 'Enable highlight video sound' : 'Mute highlight video sound');
    sound.setAttribute('aria-pressed', String(!off));
  }
  function showPlay(label = 'Play highlight') {
    play.textContent = label;
    play.hidden = false;
  }
  function resetProgress() {
    lastTime = video.currentTime;
    lastProgress = performance.now();
  }
  if (watchesFrames) {
    const watchFrame = () => {
      lastFrame = performance.now();
      if (stalled && !video.paused) { stalled = false; retryUsed = false; play.hidden = true; }
      video.requestVideoFrameCallback(watchFrame);
    };
    video.requestVideoFrameCallback(watchFrame);
  }
  function attemptPlay(force = false) {
    if (leaving || (!force && (manualPause || reducedMotion || pending))) return;
    const token = ++playingRequest;
    pending = true;
    resetProgress();
    lastFrame = performance.now();
    // Call play directly from user click when possible; iOS can block unrequested autoplay.
    video.play().then(() => {
      if (token !== playingRequest) return;
      pending = false;
      if (leaving) { video.pause(); return; }
      if (!video.paused) play.hidden = true;
    }).catch(() => {
      if (token !== playingRequest) return;
      pending = false;
      showPlay(stalled ? 'Resume highlight' : 'Play highlight');
    });
  }
  function silentAutoplay() {
    if (leaving || document.hidden || !visible || manualPause || reducedMotion || !video.muted) return;
    if (video.paused) attemptPlay();
  }
  sound.addEventListener('click', () => {
    if (!video.muted && video.volume !== 0) {
      video.muted = true;
      syncSound();
      return;
    }
    video.muted = false;
    if (video.volume === 0) video.volume = 0.25;
    syncSound();
    manualPause = false;
    attemptPlay(true);
  });
  play.addEventListener('click', () => {
    manualPause = false;
    retryUsed = false;
    if (video.error || (stalled && video.readyState < 2)) {
      // Reload only when the media actually failed to load or buffer.
      video.load();
    } else if (stalled && !video.paused) {
      suppressPause = true;
      video.pause();
      suppressPause = false;
    }
    stalled = false;
    attemptPlay(true);
  });
  video.addEventListener('volumechange', syncSound);
  video.addEventListener('playing', () => {
    pending = false;
    stalled = false;
    resetProgress();
    play.hidden = true;
  });
  video.addEventListener('timeupdate', () => {
    if (Math.abs(video.currentTime - lastTime) > 0.04) {
      resetProgress();
      if (!watchesFrames || performance.now() - lastFrame < 3500) {
        stalled = false;
        retryUsed = false;
        if (!video.paused) play.hidden = true;
      }
    }
  });
  for (const event of ['pointerdown', 'touchstart', 'keydown']) {
    video.addEventListener(event, () => { lastNativeInteraction = performance.now(); }, {passive: true});
  }
  video.addEventListener('pause', () => {
    if (leaving || suppressPause) return;
    if (performance.now() - lastNativeInteraction < 1200) manualPause = true;
    showPlay();
  });
  video.addEventListener('play', () => { manualPause = false; });
  video.addEventListener('error', () => {
    pending = false;
    stalled = true;
    showPlay('Retry highlight');
  });
  video.addEventListener('canplay', silentAutoplay);

  sound.hidden = false;
  syncSound();
  if (reducedMotion) video.pause();
  if (video.paused) showPlay();
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      visible = entries.some(entry => entry.isIntersecting);
      if (visible) {
        resetProgress();
        lastFrame = performance.now();
        retryUsed = false;
        silentAutoplay();
      }
    }, {threshold: 0.1});
    observer.observe(video);
  } else {
    visible = true;
    silentAutoplay();
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      resetProgress();
      silentAutoplay();
    }
  });
  // Detect a decoder/network stall without overriding intentional pause or looping restarts.
  window.setInterval(() => {
    if (leaving || document.hidden || !visible || video.paused || video.seeking || manualPause) return;
    if (Math.abs(video.currentTime - lastTime) > 0.04) resetProgress();
    const timeStalled = performance.now() - lastProgress >= 3500;
    const frameStalled = watchesFrames && performance.now() - lastFrame >= 4500;
    if (!timeStalled && !frameStalled) return;
    stalled = true;
    showPlay('Resume highlight');
    if (!retryUsed && video.muted && !pending && !reducedMotion) {
      retryUsed = true;
      suppressPause = true;
      video.pause();
      suppressPause = false;
      attemptPlay();
    }
  }, 1000);
  window.addEventListener('pagehide', () => {
    leaving = true;
    playingRequest++;
    pending = false;
    video.muted = true;
    video.pause();
    syncSound();
  });
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    leaving = false;
    manualPause = false;
    retryUsed = false;
    video.muted = true;
    resetProgress();
    syncSound();
    silentAutoplay();
  });
})();
