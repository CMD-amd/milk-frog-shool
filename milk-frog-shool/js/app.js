/* ==========================================================================
   柳州奶蛙中学 · 主逻辑
   动画播完自动跳转；「关于」按钮可打开免责声明，打开时暂停倒计时。
   对外暴露 window.Naiwa，方便你后续挂自己的 JS：
     Naiwa.on('start', fn)          动画开始
     Naiwa.on('finish', fn)         进入冲刺收尾
     Naiwa.on('beforeRedirect', fn) 即将跳转（可在这里做埋点/拦截）
     Naiwa.cancel() / Naiwa.skip()  手动拦截 / 立即跳转
     Naiwa.pause() / Naiwa.resume() 暂停 / 恢复跳转倒计时
     Naiwa.config                   当前配置（即 config.js 的对象）
   ========================================================================== */
(function (global) {
  'use strict';

  var cfg = Object.assign({}, global.NW_CONFIG || {});
  var listeners = {};
  var mainTimer = null;
  var typeTimer = null;
  var pendingFn = null;
  var pendingRemaining = 0;
  var pendingDeadline = 0;
  var paused = false;
  var cancelled = false;
  var started = false;

  function $(sel, root) { return (root || document).querySelector(sel); }

  function on(evt, fn) {
    (listeners[evt] || (listeners[evt] = [])).push(fn);
    return api;
  }

  function emit(evt, payload) {
    (listeners[evt] || []).forEach(function (fn) {
      try { fn(payload); }
      catch (e) { if (cfg.debug) console.error('[Naiwa] listener error:', e); }
    });
  }

  /* 跳转倒计时：暂停时记住剩余时间，恢复后接着走 */
  function runPending() {
    var fn = pendingFn;
    pendingFn = null;
    mainTimer = null;
    if (fn && !paused && !cancelled) fn();
  }

  function scheduleNext(fn, ms) {
    clearTimeout(mainTimer);
    pendingFn = fn;
    pendingRemaining = Math.max(0, Number(ms) || 0);
    pendingDeadline = Date.now() + pendingRemaining;
    mainTimer = paused ? null : setTimeout(runPending, pendingRemaining);
  }

  function pause() {
    if (cancelled || paused || !started || !pendingFn) return;
    paused = true;
    clearTimeout(mainTimer);
    mainTimer = null;
    pendingRemaining = Math.max(0, pendingDeadline - Date.now());
    document.body.classList.add('nw-paused');
  }

  function resume() {
    if (cancelled || !paused) return;
    paused = false;
    document.body.classList.remove('nw-paused');
    if (pendingFn) mainTimer = setTimeout(runPending, pendingRemaining);
  }

  /* 逐字打字机效果 */
  function typeText(el, text, speed) {
    if (!el || !text) return;
    var i = 0;
    (function step() {
      if (cancelled) return;
      el.textContent = text.slice(0, ++i);
      if (i < text.length) typeTimer = setTimeout(step, speed);
    })();
  }

  /* 生成背景漂浮粒子：红金两色，取自校徽与奶娃。
     只落在左右两侧，避开中间的文案区 */
  function makeBubbles(count) {
    var layer = $('#nw-bg');
    if (!layer || !count) return;
    for (var i = 0; i < count; i++) {
      var b = document.createElement('i');
      b.className = i % 3 === 0 ? 'nw-bubble is-gold' : 'nw-bubble';
      var left = Math.random() * 100;
      if (left > 26 && left < 74) left = left < 50 ? left - 30 : left + 30;
      b.style.left = left.toFixed(2) + '%';
      b.style.animationDelay = (-Math.random() * 6).toFixed(2) + 's';
      b.style.animationDuration = (5 + Math.random() * 5).toFixed(2) + 's';
      b.style.setProperty('--bubble-size', (5 + Math.random() * 12).toFixed(0) + 'px');
      layer.appendChild(b);
    }
  }

  /* 图片加载失败时隐藏，避免出现破图 */
  function guardImages() {
    document.querySelectorAll('.nw-scene img').forEach(function (img) {
      img.addEventListener('error', function () {
        var host = img.closest('.nw-emblem, .nw-naiwa');
        if (host) host.style.display = 'none';
      });
    });
  }

  /* 入场动画结束后清掉 animation，锁定终态。
     个别环境下 CSS 动画可能不推进，这样能保证元素始终可见 */
  function lockFinalState() {
    var EMBLEM_IN = 1100;
    var NAIWA_IN = 900 + Number(cfg.runDuration || 760);

    setTimeout(function () {
      var emblem = $('.nw-emblem');
      if (emblem) emblem.style.animation = 'none';
    }, EMBLEM_IN + 150);

    setTimeout(function () {
      var naiwa = $('.nw-naiwa');
      if (naiwa) naiwa.style.animation = 'none';
    }, NAIWA_IN + 150);
  }

  function go() {
    if (cancelled) return;
    emit('beforeRedirect', { target: cfg.target });
    if (cfg.debug) {
      console.log('[Naiwa] debug 模式，本次不跳转。目标：' + cfg.target);
      document.body.classList.remove('nw-finishing');
      return;
    }
    window.location.replace(cfg.target);
  }

  /* 先播放冲刺收尾，再跳转 */
  function finish() {
    if (cancelled) return;
    emit('finish', { target: cfg.target });
    document.body.classList.add('nw-finishing');
    var wait = Number(cfg.finishDuration);
    if (wait > 0) scheduleNext(go, wait);
    else go();
  }

  function start() {
    if (started) return;
    started = true;

    var duration = Number(cfg.duration) || 5600;
    var finishWait = Number(cfg.finishDuration) || 0;

    /* 让 CSS 进度环与 JS 时长保持一致：只改 config.js 一处即可 */
    document.documentElement.style.setProperty(
      '--nw-fill-speed',
      Math.max(0, duration - finishWait) + 'ms'
    );

    /* 「关于」按钮等主动画走完一半后再淡入 */
    document.documentElement.style.setProperty(
      '--nw-note-delay',
      Math.round(duration / 2) + 'ms'
    );

    guardImages();
    lockFinalState();
    makeBubbles(Number(cfg.bubbleCount) || 0);
    document.body.classList.add('nw-started');

    typeText($('#status'), cfg.statusText, 45);

    scheduleNext(finish, duration);
    emit('start', { target: cfg.target, duration: duration });
  }

  function cancel() {
    if (cancelled || !started) return;
    cancelled = true;
    clearTimeout(mainTimer);
    clearTimeout(typeTimer);
    pendingFn = null;
    paused = false;
    document.body.classList.remove('nw-finishing');
    document.body.classList.remove('nw-paused');

    var bar = $('.nw-progress-bar');
    if (bar) bar.style.animationPlayState = 'paused';

    emit('cancel');
  }

  function skip() {
    if (cancelled) return;
    clearTimeout(mainTimer);
    pendingFn = null;
    paused = false;
    document.body.classList.remove('nw-paused');
    go();
  }

  function destroy() {
    clearTimeout(mainTimer);
    clearTimeout(typeTimer);
    pendingFn = null;
    paused = false;
    cancelled = true;
    document.body.classList.remove('nw-paused');
    emit('destroy');
  }

  /* 「关于」按钮：点开才显示免责声明，打开期间暂停跳转 */
  function initAbout() {
    var btn = $('#aboutBtn');
    var dialog = $('#aboutDialog');
    var closeBtn = $('#aboutClose');
    if (!btn || !dialog) return;

    function closeDialog() {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
      resume();
      btn.focus();
    }

    btn.addEventListener('click', function () {
      if (dialog.open) return;
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
      pause();
    });

    if (closeBtn) closeBtn.addEventListener('click', closeDialog);

    /* 弹窗本身无内边距，点到弹窗元素即视为点到遮罩 */
    dialog.addEventListener('click', function (e) {
      if (e.target === dialog) closeDialog();
    });

    /* 关闭按钮 / Esc / 遮罩都会触发 close，在这里统一恢复 */
    dialog.addEventListener('close', function () {
      resume();
      btn.focus();
    });
  }

  var api = {
    on: on,
    emit: emit,
    start: start,
    cancel: cancel,
    skip: skip,
    pause: pause,
    resume: resume,
    destroy: destroy,
    config: cfg,
    isCancelled: function () { return cancelled; }
  };

  global.Naiwa = api;

  function init() {
    initAbout();
    start();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})(window);
