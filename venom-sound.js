/* Independent soundtrack from the existing highlight asset. */
(() => {
  'use strict';
  const allowed = url => url.origin === location.origin &&
    ['', '/index', '/apparel', '/code-of-conduct'].includes(url.pathname.toLowerCase().replace(/\/+$/, '').replace(/\.html$/, ''));
  if (!allowed(new URL(location.href))) return;
  const PREF = 'venom.sound.preference.v1', POS = 'venom.sound.position.v1', STARTED = 'venom.sound.started.v1';
  const get = (storage, key) => { try { return window[storage].getItem(key); } catch { return null; } };
  const set = (storage, key, value) => { try { window[storage].setItem(key, value); } catch {} };
  let preferred = get('localStorage', PREF) !== 'muted', active = true, pending = false, restoring = true, intent = 0;
  const audio = document.createElement('audio');
  audio.id = 'venom-background-audio';
  audio.preload = 'none';
  audio.loop = true;
  audio.src = '/assets/venom-team-highlights.mp4?v=20261222b';
  audio.volume = 0.25;
  audio.setAttribute('playsinline', '');
  audio.setAttribute('aria-hidden', 'true');
  document.body.append(audio);
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'venom-sound-toggle';
  button.className = 'venom-sound-toggle';
  button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z"/><g class="sound-waves"><path d="M15 9a4 4 0 0 1 0 6"/><path d="M18 5a9 9 0 0 1 0 14"/></g><path class="sound-slash" d="m16 9 5 6m0-6-5 6"/></svg><span>Sound off</span>';
  document.body.append(button);
  // iOS may ignore media-element volume; route its audio through a 25% gain.
  const appleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let context;
  function prepareVolume() {
    if (!appleMobile) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!context) {
      try {
        context = new AudioContextClass();
        const gain = context.createGain();
        gain.gain.value = 0.25;
        context.createMediaElementSource(audio).connect(gain);
        gain.connect(context.destination);
        audio.volume = 1;
        context.addEventListener('statechange', sync);
      } catch { context = null; }
    }
    if (context && context.state !== 'running') context.resume().catch(() => {});
  }
  const audible = () => !audio.paused && !audio.ended && (!context || context.state === 'running');
  function sync() {
    const playing = preferred && active && audible();
    button.dataset.sound = playing ? 'on' : 'off';
    button.setAttribute('aria-pressed', String(playing));
    button.setAttribute('aria-label', playing ? 'Mute Venom background music' : 'Play Venom background music');
    button.title = playing ? 'Mute background music' : 'Play background music';
    button.querySelector('span').textContent = playing ? 'Sound on' : 'Sound off';
    if (playing) set('sessionStorage', STARTED, 'yes');
  }
  function save() {
    if (!restoring && Number.isFinite(audio.currentTime)) set('sessionStorage', POS, String(audio.currentTime));
  }
  audio.addEventListener('loadedmetadata', () => {
    if (!restoring) return;
    const position = Number(get('sessionStorage', POS));
    if (position > 0 && Number.isFinite(audio.duration) && audio.duration > 0) {
      try { audio.currentTime = position % audio.duration; } catch {}
    }
    restoring = false;
  });
  ['play', 'playing', 'pause', 'ended', 'error'].forEach(event => audio.addEventListener(event, sync));
  audio.addEventListener('timeupdate', save);
  function start(fromGesture = false) {
    if (!preferred || !active) return;
    // Safari must create/resume its audio graph inside a genuine user gesture.
    if (appleMobile && !fromGesture && !context) return;
    prepareVolume();
    if (audible() || (!fromGesture && pending)) { sync(); return; }
    const attempt = ++intent;
    pending = true;
    audio.play().then(() => {
      if (attempt !== intent) return;
      if (!preferred || !active) audio.pause();
      pending = false;
      sync();
    }).catch(() => {
      if (attempt !== intent) return;
      pending = false;
      sync();
    });
  }
  function stop() {
    intent++;
    pending = false;
    save();
    audio.pause();
    sync();
  }
  button.addEventListener('click', () => {
    if (audible()) {
      preferred = false;
      set('localStorage', PREF, 'muted');
      stop();
    } else {
      preferred = true;
      set('localStorage', PREF, 'enabled');
      start(true);
    }
  });
  function intentionalInteraction(event) {
    if (!event.isTrusted || event.target.closest?.('#venom-sound-toggle')) return;
    if (event.type === 'pointerup' && event.pointerType === 'mouse') return;
    if (event.type === 'mousedown' && event.button !== 0) return;
    if (event.type === 'keydown' && (event.repeat || event.metaKey || event.ctrlKey || event.altKey || ['Escape','Tab','Shift','Control','Alt','Meta'].includes(event.key))) return;
    const link = event.target.closest?.('a[href]');
    if (link && !allowed(new URL(link.href))) return;
    if (!audible()) start(true);
  }
  // Use activation events directly: touchend is essential on Mobile Safari,
  // where click may arrive after the transient activation has expired.
  for (const kind of ['touchend', 'pointerup', 'mousedown', 'click', 'keydown']) {
    window.addEventListener(kind, intentionalInteraction, {capture: true, passive: true});
  }
  window.addEventListener('pagehide', () => { active = false; stop(); });
  window.addEventListener('pageshow', event => {
    active = true;
    if (event.persisted && Number.isFinite(audio.duration) && audio.duration > 0) {
      const position = Number(get('sessionStorage', POS));
      if (position >= 0) { try { audio.currentTime = position % audio.duration; } catch {} }
    }
    preferred = get('localStorage', PREF) !== 'muted';
    // Ask the browser to autoplay on entry where its policy allows it.
    // If blocked, the next ordinary tap/click/key interaction retries.
    if (preferred) start();
    else sync();
  });
  window.addEventListener('storage', event => {
    if (event.key !== PREF && event.key !== null) return;
    preferred = get('localStorage', PREF) !== 'muted';
    if (!preferred) stop(); else sync();
  });
  const video = document.getElementById('venom-highlight-video');
  if (video) {
    const silenceVideo = () => { if (!video.muted) video.muted = true; };
    video.defaultMuted = true;
    silenceVideo();
    video.addEventListener('volumechange', silenceVideo);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      video.autoplay = false;
      video.pause();
    } else {
      video.play().catch(() => {});
    }
  }
  sync();
})();
