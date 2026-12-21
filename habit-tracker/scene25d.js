'use strict';

(function () {
  var STORAGE_KEY = 'tinh-son-scene-mode';
  var QUERY_PARAM = 'scene';
  var BUNDLE_SRC = 'scene3d/terrace.bundle.js';
  var VALID_MODES = { '2d': true, '3d': true };

  var booting3D = false;
  var booted3D = false;
  var webglFailed = false;
  var currentMode = '2d';
  var sceneEl = null;
  var stageEl = null;
  var toggleBtn = null;
  var periodTimer = null;

  function is3DAvailable() {
    if (window.__TS_HAS_3D__ === false) return false;
    return !webglFailed;
  }

  function readStoredMode() {
    try {
      var val = window.localStorage.getItem(STORAGE_KEY);
      return VALID_MODES[val] ? val : null;
    } catch (_) {
      return null;
    }
  }

  function writeStoredMode(mode) {
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch (_) {
      /* Ignore storage quota or private mode restrictions. */
    }
  }

  function readQueryMode() {
    try {
      var params = new URLSearchParams(window.location.search);
      var val = (params.get(QUERY_PARAM) || '').toLowerCase();
      return VALID_MODES[val] ? val : null;
    } catch (_) {
      return null;
    }
  }

  function resolveInitialMode() {
    var fromQuery = readQueryMode();
    if (fromQuery) return is3DAvailable() ? fromQuery : '2d';
    var fromStorage = readStoredMode();
    if (fromStorage) return is3DAvailable() ? fromStorage : '2d';
    return '2d';
  }

  function detectWebGL() {
    try {
      var canvas = document.createElement('canvas');
      return !!(
        window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
      );
    } catch (_) {
      return false;
    }
  }

  function resolvePeriod() {
    var app = document.getElementById('app');
    if (app && app.getAttribute('data-view') === 'training') return 'night';
    var hour = new Date().getHours();
    if (hour >= 5 && hour <= 7) return 'dawn';
    if (hour >= 8 && hour <= 16) return 'day';
    if (hour >= 17 && hour <= 19) return 'dusk';
    return 'night';
  }

  function refreshPeriod() {
    if (!sceneEl) return null;
    var period = resolvePeriod();
    if (sceneEl.getAttribute('data-scene-period') !== period) {
      sceneEl.setAttribute('data-scene-period', period);
    }
    return period;
  }

  function createSvgEl(tag, attrs) {
    var el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (var k in attrs) {
      if (Object.prototype.hasOwnProperty.call(attrs, k)) {
        el.setAttribute(k, attrs[k]);
      }
    }
    return el;
  }

  function buildSceneLayers() {
    var existing = sceneEl.querySelector('.s25-stage');
    if (existing) return existing;

    var root = document.createElement('div');
    root.className = 's25-stage';
    root.setAttribute('aria-hidden', 'true');

    // Far layer: sky gradient, stars, sun/moon, mountain ridges
    var far = document.createElement('div');
    far.className = 's25-layer s25-layer-far';

    var stars = document.createElement('div');
    stars.className = 's25-stars';
    var sun = document.createElement('div');
    sun.className = 's25-sun';
    var moon = document.createElement('div');
    moon.className = 's25-moon';

    var svg = createSvgEl('svg', {
      class: 's25-ridges',
      viewBox: '0 0 480 220',
      preserveAspectRatio: 'none',
    });
    svg.appendChild(
      createSvgEl('path', {
        class: 's25-ridge-far',
        d: 'M0,126 L44,96 L92,118 L150,74 L208,108 L266,64 L328,102 L386,78 L440,104 L480,88 L480,220 L0,220 Z',
      })
    );
    svg.appendChild(
      createSvgEl('path', {
        class: 's25-ridge-mid',
        d: 'M0,152 L58,124 L118,144 L182,112 L248,142 L314,116 L378,138 L438,118 L480,136 L480,220 L0,220 Z',
      })
    );
    svg.appendChild(
      createSvgEl('path', {
        class: 's25-ridge-near',
        d: 'M0,180 L76,158 L154,174 L236,154 L318,176 L402,156 L480,170 L480,220 L0,220 Z',
      })
    );

    far.appendChild(stars);
    far.appendChild(sun);
    far.appendChild(moon);
    far.appendChild(svg);

    // Mid layer: blended terrace backdrop + drifting cloud bands
    var mid = document.createElement('div');
    mid.className = 's25-layer s25-layer-mid';

    var backdrop = document.createElement('div');
    backdrop.className = 's25-backdrop';
    var cloudA = document.createElement('div');
    cloudA.className = 's25-cloud s25-cloud-a';
    var cloudB = document.createElement('div');
    cloudB.className = 's25-cloud s25-cloud-b';

    mid.appendChild(backdrop);
    mid.appendChild(cloudA);
    mid.appendChild(cloudB);

    // Foreground layer: mist, warm lantern aura, vignette
    var fg = document.createElement('div');
    fg.className = 's25-layer s25-layer-fg';

    var mistA = document.createElement('div');
    mistA.className = 's25-mist s25-mist-a';
    var mistB = document.createElement('div');
    mistB.className = 's25-mist s25-mist-b';
    var lantern = document.createElement('div');
    lantern.className = 's25-lantern-aura';
    var vignette = document.createElement('div');
    vignette.className = 's25-vignette';

    fg.appendChild(mistA);
    fg.appendChild(mistB);
    fg.appendChild(lantern);
    fg.appendChild(vignette);

    root.appendChild(far);
    root.appendChild(mid);
    root.appendChild(fg);

    sceneEl.insertBefore(root, sceneEl.firstChild);
    return root;
  }

  function updateToggleUI() {
    if (!toggleBtn) return;
    if (window.__TS_HAS_3D__ === false) {
      toggleBtn.classList.add('s25-toggle--static');
      toggleBtn.disabled = true;
      toggleBtn.setAttribute('aria-disabled', 'true');
      toggleBtn.setAttribute('aria-pressed', 'false');
      toggleBtn.setAttribute('aria-label', 'Chế độ cảnh 2.5D (bản không có WebGL 3D)');
      toggleBtn.innerHTML = '<span class="s25-toggle-dot" aria-hidden="true"></span><span>2.5D</span>';
      return;
    }

    var is3D = currentMode === '3d';
    toggleBtn.disabled = webglFailed;
    toggleBtn.classList.toggle('s25-toggle--static', webglFailed);
    toggleBtn.setAttribute('aria-disabled', webglFailed ? 'true' : 'false');
    toggleBtn.setAttribute('aria-pressed', is3D ? 'true' : 'false');

    if (webglFailed) {
      toggleBtn.setAttribute('aria-label', 'Không thể khởi tạo 3D, đang dùng cảnh 2.5D');
      toggleBtn.innerHTML = '<span class="s25-toggle-dot" aria-hidden="true"></span><span>2.5D</span>';
    } else if (is3D) {
      toggleBtn.setAttribute('aria-label', 'Đang bật cảnh 3D. Chạm để chuyển sang 2.5D');
      toggleBtn.innerHTML = '<span class="s25-toggle-dot" aria-hidden="true"></span><span>3D</span>';
    } else {
      toggleBtn.setAttribute('aria-label', 'Đang bật cảnh 2.5D. Chạm để bật cảnh 3D');
      toggleBtn.innerHTML = '<span class="s25-toggle-dot" aria-hidden="true"></span><span>2.5D</span>';
    }
  }

  function buildToggle() {
    var existing = sceneEl.querySelector('.s25-toggle');
    if (existing) return existing;

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'scene-mode-toggle';
    btn.className = 's25-toggle';
    btn.addEventListener('click', function () {
      if (!is3DAvailable()) return;
      var next = currentMode === '3d' ? '2d' : '3d';
      setMode(next, true);
    });
    sceneEl.appendChild(btn);
    return btn;
  }

  function handle3DFallback(reason) {
    webglFailed = true;
    booting3D = false;
    if (reason) {
      console.warn('Tĩnh Sơn: chuyển về cảnh 2.5D dự phòng', reason);
    }
    currentMode = '2d';
    if (sceneEl) sceneEl.setAttribute('data-scene-mode', '2d');
    updateToggleUI();
  }

  function boot3D() {
    if (booted3D || booting3D) return Promise.resolve(booted3D);
    if (window.__TS_HAS_3D__ === false) return Promise.resolve(false);
    if (!detectWebGL()) {
      handle3DFallback('WebGL unavailable');
      return Promise.resolve(false);
    }

    // Self-contained build path: build.cjs wraps terrace.bundle.js into __TS_BOOT_3D__.
    if (typeof window.__TS_BOOT_3D__ === 'function') {
      booting3D = true;
      try {
        var result = window.__TS_BOOT_3D__();
        return Promise.resolve(result).then(
          function () {
            booted3D = true;
            booting3D = false;
            return true;
          },
          function (err) {
            handle3DFallback(err);
            return false;
          }
        );
      } catch (err) {
        handle3DFallback(err);
        return Promise.resolve(false);
      }
    }

    // Dev mode path: lazily inject scene3d/terrace.bundle.js only when user selects 3D.
    booting3D = true;
    return new Promise(function (resolve) {
      var script = document.createElement('script');
      script.src = BUNDLE_SRC;
      script.async = true;
      script.onload = function () {
        booted3D = true;
        booting3D = false;
        resolve(true);
      };
      script.onerror = function (err) {
        handle3DFallback(err || 'Failed to load ' + BUNDLE_SRC);
        resolve(false);
      };
      document.body.appendChild(script);
    });
  }

  function setMode(mode, persist) {
    var target = VALID_MODES[mode] ? mode : '2d';
    if (target === '3d' && !is3DAvailable()) {
      target = '2d';
    }
    currentMode = target;
    if (sceneEl) {
      sceneEl.setAttribute('data-scene-mode', currentMode);
    }
    if (persist) {
      writeStoredMode(currentMode);
    }
    updateToggleUI();
    if (currentMode === '3d') {
      boot3D();
    }
    return currentMode;
  }

  function bindParallax() {
    if (!window.matchMedia || !stageEl) return;
    var mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq.matches) return;

    sceneEl.addEventListener(
      'pointermove',
      function (ev) {
        if (mq.matches || currentMode !== '2d') return;
        var rect = sceneEl.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        var nx = ((ev.clientX - rect.left) / rect.width - 0.5) * 2;
        var ny = ((ev.clientY - rect.top) / rect.height - 0.5) * 2;
        stageEl.style.setProperty('--s25-px', (nx * 6).toFixed(2) + 'px');
        stageEl.style.setProperty('--s25-py', (ny * 4).toFixed(2) + 'px');
      },
      { passive: true }
    );

    sceneEl.addEventListener(
      'pointerleave',
      function () {
        stageEl.style.setProperty('--s25-px', '0px');
        stageEl.style.setProperty('--s25-py', '0px');
      },
      { passive: true }
    );

    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', function () {
        if (mq.matches) {
          stageEl.style.setProperty('--s25-px', '0px');
          stageEl.style.setProperty('--s25-py', '0px');
        }
      });
    }
  }

  function init() {
    sceneEl = document.getElementById('scene');
    if (!sceneEl) return;

    stageEl = buildSceneLayers();
    toggleBtn = buildToggle();
    refreshPeriod();

    // Watch #app[data-view] so switching to/from Tu Luyện syncs night/day period immediately.
    var app = document.getElementById('app');
    if (app && typeof MutationObserver === 'function') {
      new MutationObserver(refreshPeriod).observe(app, {
        attributes: true,
        attributeFilter: ['data-view'],
      });
    }
    if (!periodTimer) {
      periodTimer = window.setInterval(refreshPeriod, 5 * 60 * 1000);
    }

    bindParallax();

    // Query param ?scene=2d|3d overrides view without persisting to localStorage.
    var initial = resolveInitialMode();
    setMode(initial, false);
  }

  window.TinhSonScene25D = {
    getMode: function () {
      return currentMode;
    },
    setMode: setMode,
    getPeriod: function () {
      return sceneEl ? sceneEl.getAttribute('data-scene-period') : resolvePeriod();
    },
    refreshPeriod: refreshPeriod,
    is3DAvailable: is3DAvailable,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
