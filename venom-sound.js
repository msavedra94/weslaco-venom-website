/* Keep the homepage highlight picture and its soundtrack on ONE media element. */
(() => {
  'use strict';
  const allowed = url => url.origin === location.origin &&
    ['', '/index', '/apparel', '/code-of-conduct'].includes(url.pathname.toLowerCase().replace(/\/+$/, '').replace(/\.html$/, ''));
  if (!allowed(new URL(location.href))) return;
  const PREF = 'venom.sound.preference.v1', POS = 'venom.sound.position.v1';
  const get = (storage, key) => { try { return window[storage].getItem(key); } catch { return null; } };
  const set = (storage, key, value) => { try { window[storage].setItem(key, value); } catch {} };
  let preferred = get('localStorage', PREF) !== 'muted', active = true, pending = false, restoring = true, intent = 0;
  const video = document.getElementById('venom-highlight-video');
  const media = video || document.createElement('audio');
  const reducedMotion = !!video && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const appleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  // Use the existing video directly on the homepage; audio-only on other public pages.
  // Native playback avoids competing decoders and Web Audio routing on iOS.
  if (!video) {
    media.id = 'venom-background-audio';
    media.preload = 'none';
    media.src = '/assets/venom-team-highlights.mp4?v=20261222b';
    media.setAttribute('aria-hidden', 'true');
    document.body.append(media);
  }
  media.loop = true;
  media.volume = 0.25;
  if (video) {
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    if (reducedMotion) { video.autoplay = false; video.pause(); }
  }
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'venom-sound-toggle';
  button.className = 'venom-sound-toggle';
  button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z"/><g class="sound-waves"><path d="M15 9a4 4 0 0 1 0 6"/><path d="M18 5a9 9 0 0 1 0 14"/></g><path class="sound-slash" d="m16 9 5 6m0-6-5 6"/></svg><span>Sound off</span>';
  document.body.append(button);

  const audible = () => !media.muted && media.volume !== 0 && !media.paused && !media.ended;
  function sync() {
    const playing = active && audible();
    button.dataset.sound = playing ? 'on' : 'off';
    button.setAttribute('aria-pressed', String(playing));
    button.setAttribute('aria-label', playing ? 'Mute Venom background music' : 'Play Venom background music');
    button.title = playing ? 'Mute background music' : 'Play background music';
    button.querySelector('span').textContent = playing ? 'Sound on' : 'Sound off';
  }
  function save() {
    if (!restoring && Number.isFinite(media.currentTime)) set('sessionStorage', POS, String(media.currentTime));
  }
  function restore() {
    if (!restoring) return;
    const position = Number(get('sessionStorage', POS));
    if (position > 0 && Number.isFinite(media.duration) && media.duration > 0) {
      try { media.currentTime = position % media.duration; } catch {}
    }
    restoring = false;
  }
  media.addEventListener('loadedmetadata', restore);
  if (media.readyState >= 1) restore();
  ['playing', 'play', 'pause', 'ended', 'error', 'volumechange'].forEach(event => media.addEventListener(event, sync));
  media.addEventListener('timeupdate', save);

  function playMutedVideo() {
    if (!video || !active || reducedMotion) return;
    video.muted = true;
    video.play().catch(() => {});
  }
  function startSound(fromGesture = false) {
    if (!preferred || !active || (reducedMotion && !fromGesture)) return;
    if (appleMobile && !fromGesture) return;
    if (audible() || (pending && !fromGesture)) { sync(); return; }
    const attempt = ++intent;
    pending = true;
    media.muted = false;
    if (media.volume === 0) media.volume = 0.25;
    media.play().then(() => {
      if (attempt !== intent) return;
      pending = false;
      if (!preferred || !active) {
        if (video) video.muted = true;
        else media.pause();
      }
      sync();
    }).catch(() => {
      if (attempt !== intent) return;
      pending = false;
      // If sound is blocked, keep the highlight moving silently.
      if (video) playMutedVideo();
      sync();
    });
  }
  function muteSound() {
    intent++;
    pending = false;
    save();
    if (video) {
      // Muting does not pause or reset the highlight video.
      video.muted = true;
      if (video.paused && !reducedMotion && !manualPause) playMutedVideo();
    } else media.pause();
    sync();
  }
  let manualPause = false;
  button.addEventListener('click', () => {
    if (audible()) {
      preferred = false;
      set('localStorage', PREF, 'muted');
      muteSound();
    } else {
      preferred = true;
      manualPause = false;
      set('localStorage', PREF, 'enabled');
      startSound(true);
    }
  });
  function intentionalInteraction(event) {
    if (!event.isTrusted || event.target.closest?.('#venom-sound-toggle')) return;
    if (event.type === 'pointerup' && event.pointerType === 'mouse') return;
    if (event.type === 'mousedown' && event.button !== 0) return;
    if (event.type === 'keydown' && (event.repeat || event.metaKey || event.ctrlKey || event.altKey || ['Escape','Tab','Shift','Control','Alt','Meta'].includes(event.key))) return;
    const link = event.target.closest?.('a[href]');
    if (link && !allowed(new URL(link.href))) return;
    if (video && event.target === video) {
      // Don't compete with the video's own play/pause buttons.
      if (preferred && video.paused) video.muted = false;
      return;
    }
    if (!audible() && !manualPause) startSound(true);
  }
  for (const kind of ['touchend', 'pointerup', 'mousedown', 'click', 'keydown']) {
    window.addEventListener(kind, intentionalInteraction, {capture: true, passive: true});
  }
  if (video) {
    // Preserve native play/pause controls; don't restart a video someone deliberately paused.
    let lastVideoInteraction = -Infinity;
    video.addEventListener('pointerdown', () => { lastVideoInteraction = performance.now(); });
    video.addEventListener('keydown', () => { lastVideoInteraction = performance.now(); });
    video.addEventListener('pause', () => {
      if (active && !pending && performance.now() - lastVideoInteraction < 1500) manualPause = true;
    });
    video.addEventListener('play', () => { manualPause = false; });
    if ('IntersectionObserver' in window && !reducedMotion) {
      const observer = new IntersectionObserver(entries => {
        if (!active || manualPause || !entries.some(entry => entry.isIntersecting)) return;
        if (video.paused) {
          // Safari can suspend muted autoplay offscreen; resume when visible.
          if (preferred && !video.muted) {
            video.play().catch(playMutedVideo);
          } else playMutedVideo();
        }
      }, {threshold: 0.1});
      observer.observe(video);
    }
    playMutedVideo();
  }
  window.addEventListener('pagehide', () => {
    active = false;
    intent++;
    pending = false;
    save();
    media.pause();
    sync();
  });
  window.addEventListener('pageshow', event => {
    active = true;
    if (event.persisted && Number.isFinite(media.duration) && media.duration > 0) {
      const position = Number(get('sessionStorage', POS));
      if (position >= 0) { try { media.currentTime = position % media.duration; } catch {} }
    }
    preferred = get('localStorage', PREF) !== 'muted';
    if (preferred && !appleMobile) startSound();
    else if (video && !manualPause && !audible()) playMutedVideo();
    sync();
  });
  window.addEventListener('storage', event => {
    if (event.key !== PREF && event.key !== null) return;
    preferred = get('localStorage', PREF) !== 'muted';
    if (!preferred) muteSound(); else sync();
  });
  sync();
})();
