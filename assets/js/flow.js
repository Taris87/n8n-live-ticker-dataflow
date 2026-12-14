/*
 * Rendering und Animation des Workflow-Diagramms.
 * Keine Abhängigkeiten, läuft auch direkt per Doppelklick auf index.html.
 */
(function () {
  'use strict';

  var FLOW = window.FLOW;
  var svg = document.getElementById('flow');
  if (!FLOW || !svg) return;

  var NS = 'http://www.w3.org/2000/svg';
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- Layout ---------- */

  var COL = 112;
  var X0 = 60;
  var HALF = 28;
  var ROW_Y = { sat: 72, '-1': 190, '0': 330, '1': 458 };
  var VIEW_W = X0 * 2 + 11 * COL;
  var VIEW_H = 532;

  /* ---------- Timing ---------- */

  var SPEED = 0.17;      // Pixel pro Millisekunde
  var DWELL = 2800;      // Lesezeit pro Schritt beim Abspielen
  var START_DELAY = 900;

  var TONES = { ok: 'var(--teal)', warn: 'var(--amber)', error: 'var(--coral)' };
  var PACKET_LABELS = { req: 'Request', author: 'author', msg: 'msg_org', ai: 'output', err: 'Fehler' };

  var canvas = document.getElementById('canvas');
  var ui = {
    scenarios: document.getElementById('scenarios'),
    progress: document.getElementById('progress'),
    play: document.getElementById('btn-play'),
    prev: document.getElementById('btn-prev'),
    next: document.getElementById('btn-next'),
    restart: document.getElementById('btn-restart'),
    panel: document.getElementById('panel'),
    eyebrow: document.getElementById('step-eyebrow'),
    title: document.getElementById('step-title'),
    text: document.getElementById('step-text'),
    meta: document.getElementById('step-meta'),
    dataTitle: document.getElementById('data-title'),
    dataTag: document.getElementById('data-tag'),
    dataBody: document.getElementById('data-body')
  };

  var nodeById = {};
  var edgeById = {};

  FLOW.nodes.forEach(function (n) {
    n.x = X0 + n.col * COL + (n.dx || 0);
    n.y = ROW_Y[String(n.row)];
    nodeById[n.id] = n;
  });
  FLOW.edges.forEach(function (e) { edgeById[e.id] = e; });

  /* ---------- Helfer ---------- */

  function el(tag, attrs, parent) {
    var node = document.createElementNS(NS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(node);
    return node;
  }

  function addText(parent, value, x, y, cls, anchor) {
    var t = el('text', { x: x, y: y, class: cls, 'text-anchor': anchor || 'middle' }, parent);
    t.textContent = value;
    return t;
  }

  function addIcon(parent, name, size) {
    var s = el('svg', { x: -size / 2, y: -size / 2, width: size, height: size, viewBox: '0 0 24 24', class: 'node-ico', 'aria-hidden': 'true' }, parent);
    el('use', { href: '#i-' + name }, s);
    return s;
  }

  function esc(str) {
    return String(str).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function highlightJSON(value) {
    var json = JSON.stringify(value, null, 2);
    var re = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;
    var out = '';
    var last = 0;
    json.replace(re, function (m, str, colon, lit, num, idx) {
      out += esc(json.slice(last, idx));
      if (str) {
        var cls = colon ? 'j-key' : (str.indexOf('(entfernt)') > -1 || str.indexOf('‹') > -1 ? 'j-red' : 'j-str');
        out += '<span class="' + cls + '">' + esc(str) + '</span>' + (colon ? esc(colon) : '');
      } else if (lit) {
        out += '<span class="j-lit">' + m + '</span>';
      } else {
        out += '<span class="j-num">' + m + '</span>';
      }
      last = idx + m.length;
      return m;
    });
    return out + esc(json.slice(last));
  }

  function ease(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  /* ---------- Geometrie ---------- */

  function outPort(n, port) {
    if (n.sat) return { x: n.x, y: n.y + 20 };
    return { x: n.x + HALF, y: n.y + (port || 0) * 13 };
  }

  function inPort(n, port) {
    return { x: n.x - HALF, y: n.y + (port || 0) * 13 };
  }

  function pathFor(e) {
    var a = nodeById[e.from];
    var b = nodeById[e.to];
    var p, q;
    if (e.kind === 'sub') {
      p = { x: a.x, y: a.y + 20 };
      q = { x: b.x + (e.toX || 0), y: b.y - HALF };
      return 'M' + p.x + ' ' + p.y + ' C ' + p.x + ' ' + (p.y + 44) + ', ' + q.x + ' ' + (q.y - 44) + ', ' + q.x + ' ' + q.y;
    }
    p = outPort(a, e.fromPort);
    q = inPort(b, e.toPort);
    if (Math.abs(p.y - q.y) < 0.5) return 'M' + p.x + ' ' + p.y + ' L ' + q.x + ' ' + q.y;
    var dx = Math.max(36, (q.x - p.x) * 0.5);
    return 'M' + p.x + ' ' + p.y + ' C ' + (p.x + dx) + ' ' + p.y + ', ' + (q.x - dx) + ' ' + q.y + ', ' + q.x + ' ' + q.y;
  }

  /* ---------- Diagramm aufbauen ---------- */

  svg.setAttribute('viewBox', '0 0 ' + VIEW_W + ' ' + VIEW_H);
  var gEdges = el('g', { class: 'edges' }, svg);
  var gFlows = el('g', { class: 'flows' }, svg);
  var gPorts = el('g', { class: 'ports' }, svg);
  var gNodes = el('g', { class: 'nodes' }, svg);
  var gPackets = el('g', { class: 'packets' }, svg);

  FLOW.edges.forEach(function (e) {
    var d = pathFor(e);
    var cls = 'k-' + (e.kind || 'main');
    e.path = el('path', { d: d, class: 'edge ' + cls }, gEdges);
    e.flow = el('path', { d: d, class: 'edge-flow ' + cls }, gFlows);
    e.len = e.path.getTotalLength();

    if (e.kind !== 'sub') {
      var a = outPort(nodeById[e.from], e.fromPort);
      var b = inPort(nodeById[e.to], e.toPort);
      el('circle', { cx: a.x, cy: a.y, r: 3.5, class: 'port' }, gPorts);
      el('circle', { cx: b.x, cy: b.y, r: 3.5, class: 'port' }, gPorts);
    }
    if (e.label) {
      var s = outPort(nodeById[e.from], e.fromPort);
      addText(gPorts, e.label, s.x + 8, s.y + ((e.fromPort || 0) < 0 ? -8 : 16), 'edge-label', 'start');
    }
  });

  FLOW.nodes.forEach(function (n) {
    var g = el('g', {
      class: 'node' + (n.ext ? ' ext' : '') + (n.sat ? ' sat' : ''),
      transform: 'translate(' + n.x + ' ' + n.y + ')',
      tabindex: '0',
      role: 'button',
      'aria-label': n.label + ', ' + n.sub + ': Details anzeigen'
    }, gNodes);

    if (n.sat) {
      el('circle', { r: 27, class: 'halo' }, g);
      el('circle', { r: 20, class: 'tile' }, g);
      addIcon(g, n.icon, 18);
      var left = n.side === 'left';
      addText(g, n.label, left ? -30 : 30, -2, 'lbl', left ? 'end' : 'start');
      addText(g, n.sub, left ? -30 : 30, 14, 'sub', left ? 'end' : 'start');
    } else {
      el('rect', { x: -36, y: -36, width: 72, height: 72, rx: 20, class: 'halo' }, g);
      el('rect', { x: -HALF, y: -HALF, width: HALF * 2, height: HALF * 2, rx: 15, class: 'tile' }, g);
      addIcon(g, n.icon, 24);
      var badge = el('g', { class: 'badge', transform: 'translate(24 -24)' }, g);
      el('circle', { r: 8 }, badge);
      el('path', { d: 'M-3.5 0l2.4 2.4 4.4-4.8', class: 'b-ok' }, badge);
      el('path', { d: 'M0 -4v4.2M0 3.6v.4', class: 'b-fail' }, badge);
      addText(g, n.label, 0, 48, 'lbl');
      addText(g, n.sub, 0, 64, 'sub');
    }

    n.g = g;
    g.addEventListener('click', function () { inspect(n.id); });
    g.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        inspect(n.id);
      }
    });
  });

  /* ---------- Szenarien vorbereiten ---------- */

  FLOW.scenarios.forEach(function (sc) {
    var nodes = {};
    var edges = {};
    sc.steps.forEach(function (s) {
      nodes[s.node] = true;
      (s.moves || []).concat(s.park || []).forEach(function (m) {
        var e = edgeById[m.edge];
        edges[e.id] = true;
        nodes[e.from] = true;
        nodes[e.to] = true;
      });
      (s.subs || []).forEach(function (id) {
        edges[id] = true;
        nodes[edgeById[id].from] = true;
      });
    });
    sc.member = { nodes: nodes, edges: edges };

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'scenario-btn';
    btn.textContent = sc.label;
    btn.style.setProperty('--sc', sc.color);
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', function () {
      setScenario(sc.id, !reduceMotion.matches);
    });
    ui.scenarios.appendChild(btn);
    sc.button = btn;
  });

  /* ---------- Zustand ---------- */

  var player = {
    sc: null,
    i: 0,
    playing: false,
    arrived: false,
    timer: 0,
    raf: 0,
    token: 0,
    inspecting: null,
    finished: false
  };

  function clearTimer() {
    clearTimeout(player.timer);
    player.timer = 0;
  }

  function setPlaying(on) {
    player.playing = on;
    if (!on) clearTimer();
    var use = ui.play.querySelector('use');
    var label = ui.play.querySelector('span');
    use.setAttribute('href', on ? '#i-pause' : (player.finished ? '#i-restart' : '#i-play'));
    label.textContent = on ? 'Pause' : (player.finished ? 'Nochmal' : 'Abspielen');
    ui.play.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  function applyState() {
    var sc = player.sc;
    var steps = sc.steps;
    var cur = steps[player.i];
    var visited = {};
    var failed = {};
    var onEdges = {};
    var nowEdges = {};

    for (var k = 0; k <= player.i; k++) {
      var s = steps[k];
      var reached = k < player.i || player.arrived;
      if (reached) {
        visited[s.node] = true;
        if (s.fail || nodeById[s.node].stop) failed[s.node] = true;
      }
      (s.moves || []).forEach(function (m) {
        onEdges[m.edge] = true;
        if (k === player.i) nowEdges[m.edge] = true;
      });
      (s.subs || []).forEach(function (id) {
        onEdges[id] = true;
        if (k === player.i) nowEdges[id] = true;
        if (reached) visited[edgeById[id].from] = true;
      });
    }

    FLOW.nodes.forEach(function (n) {
      var c = n.g.classList;
      c.toggle('off', !sc.member.nodes[n.id]);
      c.toggle('done', !!visited[n.id]);
      c.toggle('fail', !!failed[n.id]);
      c.toggle('active', n.id === cur.node);
      c.toggle('arrived', n.id === cur.node && player.arrived);
    });

    FLOW.edges.forEach(function (e) {
      e.path.classList.toggle('on', !!onEdges[e.id]);
      e.path.classList.toggle('off', !sc.member.edges[e.id]);
      e.flow.classList.toggle('now', !!nowEdges[e.id]);
    });

    var last = steps.length - 1;
    ui.prev.disabled = player.i === 0;
    ui.next.disabled = player.i === last;

    Array.prototype.forEach.call(ui.progress.querySelectorAll('button'), function (b, idx) {
      b.classList.toggle('seen', idx <= player.i);
      if (idx === player.i) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
    });
  }

  /* ---------- Panel ---------- */

  function tickerHTML(t) {
    return '<div class="ticker-mock">' +
      '<div class="tm-head"><span class="live-dot" aria-hidden="true"></span>LIVE · PROJEKT-TICKER</div>' +
      '<ul>' +
      '<li class="new"><time>gerade eben</time><p>' + esc(t.text) + '</p><span class="who">' + esc(t.author) + '</span></li>' +
      '<li><time>vor 2 Std.</time><p>Ein Fehler bei der Weiterleitung auf der Login-Seite im Safari-Browser wurde behoben.</p></li>' +
      '<li><time>gestern</time><p>Das Team hat die Entwürfe für das neue Dashboard-Design abgestimmt; die Umsetzung startet nächste Woche.</p></li>' +
      '</ul></div>';
  }

  function renderPanel(c) {
    ui.panel.style.setProperty('--tone', TONES[c.tone] || 'var(--teal)');
    ui.eyebrow.textContent = c.eyebrow;
    ui.title.textContent = c.title;
    ui.text.textContent = c.text || '';

    ui.meta.innerHTML = '';
    (c.meta || []).forEach(function (row) {
      var dt = document.createElement('dt');
      var dd = document.createElement('dd');
      dt.textContent = row[0];
      dd.textContent = row[1];
      ui.meta.appendChild(dt);
      ui.meta.appendChild(dd);
    });

    var oldBack = ui.panel.querySelector('.panel-back');
    if (oldBack) oldBack.remove();
    if (c.back) {
      var back = document.createElement('button');
      back.type = 'button';
      back.className = 'panel-back';
      back.textContent = 'Zurück zu Schritt ' + (player.i + 1);
      back.addEventListener('click', function () {
        clearInspect();
        renderStep();
      });
      ui.meta.insertAdjacentElement('afterend', back);
    }

    ui.dataTitle.textContent = c.dataTitle || 'Daten';
    ui.dataTag.textContent = c.tag || 'Beispieldaten';

    if (c.ticker) {
      ui.dataBody.innerHTML = tickerHTML(c.ticker);
    } else if (c.code) {
      ui.dataBody.innerHTML = '<pre><code>' + esc(c.code) + '</code></pre>';
    } else if (c.text_data) {
      ui.dataBody.innerHTML = '<pre>' + esc(c.text_data) + '</pre>';
    } else if (c.data !== undefined) {
      ui.dataBody.innerHTML = '<pre>' + highlightJSON(c.data) + '</pre>';
    } else {
      ui.dataBody.innerHTML = '';
    }
    ui.dataBody.scrollTop = 0;
  }

  function renderStep() {
    var s = player.sc.steps[player.i];
    var n = nodeById[s.node];
    renderPanel({
      eyebrow: 'Schritt ' + (player.i + 1) + ' / ' + player.sc.steps.length + ' · ' + n.label,
      title: s.title,
      text: s.text,
      meta: s.meta,
      dataTitle: s.dataTitle,
      data: s.data,
      code: s.code,
      text_data: s.text_data,
      ticker: s.ticker,
      tone: s.tone
    });
  }

  function inspect(id) {
    var n = nodeById[id];
    setPlaying(false);
    clearInspect();
    player.inspecting = id;
    n.g.classList.add('inspect');
    var info = n.info;
    renderPanel({
      eyebrow: 'Node-Details · ' + n.label,
      title: info.title,
      text: info.text,
      meta: info.meta,
      dataTitle: info.dataTitle,
      data: info.data,
      code: info.code,
      text_data: info.text_data,
      ticker: info.ticker,
      tone: n.stop ? 'error' : null,
      tag: info.code ? 'aus dem Workflow' : (info.ticker ? 'Beispieldaten' : 'Konfiguration'),
      back: true
    });
  }

  function clearInspect() {
    if (!player.inspecting) return;
    nodeById[player.inspecting].g.classList.remove('inspect');
    player.inspecting = null;
  }

  /* ---------- Fortschritt ---------- */

  function buildProgress() {
    ui.progress.innerHTML = '';
    player.sc.steps.forEach(function (s, idx) {
      var li = document.createElement('li');
      var b = document.createElement('button');
      b.type = 'button';
      b.title = (idx + 1) + ' · ' + s.title;
      b.setAttribute('aria-label', 'Schritt ' + (idx + 1) + ': ' + s.title);
      if (s.tone === 'error') b.classList.add('err');
      b.addEventListener('click', function () {
        setPlaying(false);
        go(idx);
      });
      li.appendChild(b);
      ui.progress.appendChild(li);
    });
  }

  /* ---------- Pakete ---------- */

  function clearPackets() {
    cancelAnimationFrame(player.raf);
    while (gPackets.firstChild) gPackets.removeChild(gPackets.firstChild);
  }

  function makePacket(m, slot) {
    var g = el('g', { class: 'packet pk-' + m.type }, gPackets);
    el('circle', { r: 12, class: 'pk-glow' }, g);
    el('circle', { r: 6, class: 'pk-dot' }, g);
    addText(g, m.label || PACKET_LABELS[m.type] || '', 0, slot % 2 ? 24 : -14, 'pk-label');
    return g;
  }

  function placeAt(g, e, len) {
    var p = e.path.getPointAtLength(Math.max(0, len));
    g.setAttribute('transform', 'translate(' + p.x + ' ' + p.y + ')');
  }

  function prepare(list) {
    var perEdge = {};
    return list.map(function (m) {
      var e = edgeById[m.edge];
      var slot = perEdge[m.edge] || 0;
      perEdge[m.edge] = slot + 1;
      var endLen = Math.max(0, e.len - 10 - slot * 24);
      return {
        m: m,
        e: e,
        g: makePacket(m, slot),
        endLen: endLen,
        dur: Math.min(1400, Math.max(750, endLen / SPEED)),
        delay: slot * 320
      };
    });
  }

  function animate(items, done) {
    var t0 = performance.now();
    items.forEach(function (it) {
      placeAt(it.g, it.e, 0);
      if (it.delay) it.g.style.opacity = '0';
    });
    function frame(now) {
      var finished = true;
      items.forEach(function (it) {
        var elapsed = now - t0 - it.delay;
        var t = elapsed / it.dur;
        if (t < 1) finished = false;
        if (elapsed < 0) return;
        it.g.style.opacity = '';
        placeAt(it.g, it.e, ease(Math.min(1, t)) * it.endLen);
      });
      if (finished) {
        items.forEach(function (it) { it.g.classList.add('parked'); });
        done();
      } else {
        player.raf = requestAnimationFrame(frame);
      }
    }
    player.raf = requestAnimationFrame(frame);
  }

  /* ---------- Kamera ---------- */

  var lastUserScroll = 0;
  var programmaticScroll = false;
  canvas.addEventListener('scroll', function () {
    if (!programmaticScroll) lastUserScroll = performance.now();
  }, { passive: true });
  canvas.addEventListener('pointerdown', function () { lastUserScroll = performance.now(); });

  function follow(id) {
    if (canvas.scrollWidth <= canvas.clientWidth + 2) return;
    if (performance.now() - lastUserScroll < 2500) return;
    var scale = svg.getBoundingClientRect().width / VIEW_W;
    var target = nodeById[id].x * scale - canvas.clientWidth / 2;
    programmaticScroll = true;
    canvas.scrollTo({ left: Math.max(0, target), behavior: reduceMotion.matches ? 'auto' : 'smooth' });
    setTimeout(function () { programmaticScroll = false; }, 700);
  }

  /* ---------- Ablauf ---------- */

  function go(i) {
    clearTimer();
    clearPackets();
    clearInspect();
    player.i = i;
    player.arrived = false;
    player.finished = false;
    if (!player.playing) setPlaying(false);

    var step = player.sc.steps[i];
    applyState();
    renderStep();
    follow(step.node);

    prepare(step.park || []).forEach(function (it) {
      placeAt(it.g, it.e, it.endLen);
      it.g.classList.add('parked');
    });

    var token = ++player.token;
    var items = prepare(step.moves || []);
    if (!items.length || reduceMotion.matches) {
      items.forEach(function (it) {
        placeAt(it.g, it.e, it.endLen);
        it.g.classList.add('parked');
      });
      arrive(token);
    } else {
      animate(items, function () { arrive(token); });
    }
  }

  function arrive(token) {
    if (token !== player.token) return;
    player.arrived = true;
    applyState();
    if (player.playing) schedule(DWELL);
  }

  function schedule(delay) {
    clearTimer();
    player.timer = setTimeout(function () {
      if (player.i < player.sc.steps.length - 1) {
        go(player.i + 1);
      } else {
        player.finished = true;
        setPlaying(false);
      }
    }, delay);
  }

  function setScenario(id, autoplay) {
    var sc = FLOW.scenarios.filter(function (s) { return s.id === id; })[0];
    player.sc = sc;
    FLOW.scenarios.forEach(function (s) {
      s.button.setAttribute('aria-pressed', s === sc ? 'true' : 'false');
    });
    buildProgress();
    setPlaying(!!autoplay);
    go(0);
  }

  function play() {
    if (player.finished || (player.i === player.sc.steps.length - 1 && player.arrived)) {
      player.finished = false;
      setPlaying(true);
      go(0);
      return;
    }
    setPlaying(true);
    if (player.inspecting) {
      clearInspect();
      renderStep();
    }
    if (player.arrived) schedule(START_DELAY);
  }

  ui.play.addEventListener('click', function () {
    if (player.playing) setPlaying(false);
    else play();
  });
  ui.prev.addEventListener('click', function () {
    setPlaying(false);
    if (player.i > 0) go(player.i - 1);
  });
  ui.next.addEventListener('click', function () {
    setPlaying(false);
    if (player.i < player.sc.steps.length - 1) go(player.i + 1);
  });
  ui.restart.addEventListener('click', function () {
    setPlaying(!reduceMotion.matches);
    go(0);
  });

  if (reduceMotion.addEventListener) {
    reduceMotion.addEventListener('change', function (ev) {
      if (ev.matches) setPlaying(false);
    });
  }

  /* ---------- Start ---------- */

  setScenario(FLOW.scenarios[0].id, false);

  // Automatisch abspielen, sobald der Player ins Blickfeld kommt (nicht bei reduzierter Bewegung).
  if (!reduceMotion.matches && 'IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          io.disconnect();
          if (!player.playing && player.i === 0 && !player.inspecting) play();
        }
      });
    }, { threshold: 0.35 });
    io.observe(document.getElementById('player'));
  }
})();
