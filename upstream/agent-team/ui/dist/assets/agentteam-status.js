/* AgentTeam：给新界面输入框补「本地 / 工作区 / 上下文占用」状态条。
   单独文件是为了不内联（CSP 只允许 self 脚本）。 */
(function () {
  var BAR = 'q-statusbar';
  var spaceTitle = '';

  function currentSessionId() {
    var el = document.querySelector('.dsb-chat [data-bt-message-session]');
    if (!el) return '';
    var raw = el.getAttribute('data-bt-message-session') || '';
    var i = raw.indexOf(':');
    return i >= 0 ? raw.slice(i + 1) : raw;
  }

  // 只负责“没有就建”，绝不在已有节点上写内容：
  // 写内容会再次触发 MutationObserver，形成自触发循环把渲染线程卡死。
  function ensureBar() {
    var root = document.querySelector('.dsb-composer-root');
    if (!root) return null;
    var bar = root.querySelector('.' + BAR);
    if (bar) return bar;
    bar = document.createElement('div');
    bar.className = BAR;
    var local = document.createElement('span');
    local.className = 'q-local';
    local.textContent = '本地';
    var space = document.createElement('span');
    space.className = 'q-space';
    space.textContent = spaceTitle ? '📁 ' + spaceTitle : '';
    var usage = document.createElement('span');
    usage.className = 'q-usage';
    usage.title = '上下文占用';
    var track = document.createElement('i');
    var num = document.createElement('em');
    num.textContent = '0%';
    usage.appendChild(track);
    usage.appendChild(num);
    bar.appendChild(local);
    bar.appendChild(space);
    bar.appendChild(usage);
    root.appendChild(bar);
    return bar;
  }

  function setSpace(title) {
    spaceTitle = title || '';
    var sp = document.querySelector('.' + BAR + ' .q-space');
    if (!sp) return;
    var next = spaceTitle ? '📁 ' + spaceTitle : '';
    if (sp.textContent !== next) sp.textContent = next;
  }

  function refreshSpace() {
    fetch('/api/state')
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var items = (d && d.spaces && d.spaces.items) || [];
        var active = (d && d.spaces && d.spaces.active) || '';
        var hit = null;
        for (var i = 0; i < items.length; i++) if (items[i].slug === active) hit = items[i];
        setSpace(hit ? (hit.title || hit.slug || '') : active);
      })
      .catch(function () {});
  }

  function applyUsage(pct) {
    var v = Math.min(100, Math.max(0, pct));
    var i = document.querySelector('.' + BAR + ' .q-usage i');
    var n = document.querySelector('.' + BAR + ' .q-usage em');
    if (i) i.style.setProperty('--p', v + '%');
    if (n) {
      var text = Math.round(v) + '%';
      if (n.textContent !== text) n.textContent = text;
    }
  }

  function refreshUsage() {
    if (!ensureBar()) return;
    var sid = currentSessionId();
    if (!sid) return applyUsage(0);
    var uid = '';
    try { uid = localStorage.getItem('wda_uid') || ''; } catch (e) {}
    fetch('/api/sessions/usage?uid=' + encodeURIComponent(uid) + '&session_id=' + encodeURIComponent(sid))
      .then(function (r) { return r.json(); })
      .then(function (d) { applyUsage(d && d.ok ? Number(d.percent || 0) : 0); })
      .catch(function () {});
  }

  function boot() {
    ensureBar();
    refreshSpace();
    setTimeout(ensureBar, 600);
    setTimeout(ensureBar, 1800);
    setInterval(function () { ensureBar(); refreshUsage(); }, 5000);
    setInterval(refreshSpace, 15000);
    new MutationObserver(function () { ensureBar(); })
      .observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
