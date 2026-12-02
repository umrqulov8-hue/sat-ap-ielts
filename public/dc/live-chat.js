/* Ufq Live Chat: Google Meet-style video, audio, screen share, reactions & instant chat over WebRTC + Supabase Realtime. */
(function () {
  'use strict';

  var ICE = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' }
    ]
  };
  var EMOJIS = ['👍', '❤️', '😂', '😮', '👏', '🔥', '🎉'];
  var box, U, myName = 'Student', myId = '';
  var lobbyWs = null, lobbyHb = null, publicRooms = {}, lobbyTimer = null;
  var green = null; /* pre-join state */
  var call = null;  /* active meeting state */

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function btn(label, cls, fn) {
    var b = el('button', cls || 'lcbtn', label);
    b.type = 'button';
    if (fn) b.onclick = fn;
    return b;
  }
  function initials(name) {
    var parts = String(name || 'U').trim().split(/\s+/);
    return ((parts[0] || '')[0] || 'U').toUpperCase() + ((parts[1] || '')[0] || '').toUpperCase();
  }
  function genCode() {
    var chars = 'abcdefghijkmnpqrstuvwxyz23456789';
    function seg(n) {
      var s = '';
      for (var i = 0; i < n; i++) s += chars[Math.floor(Math.random() * chars.length)];
      return s;
    }
    return seg(3) + '-' + seg(4) + '-' + seg(3);
  }
  function parseCode(raw) {
    var s = String(raw || '').trim();
    try {
      if (s.indexOf('http') === 0 || s.indexOf('/') === 0) {
        var u = new URL(s, location.origin);
        var r = u.searchParams.get('room');
        if (r) s = r;
      }
    } catch (e) { /* not a url */ }
    return s.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24);
  }
  function roomUrl(code) {
    return location.origin + '/live-chat?room=' + encodeURIComponent(code);
  }
  function copyLink(code) {
    var link = roomUrl(code);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link).then(function () {
        if (U) U.toast('Uchrashuv havolasi nusxalandi!');
      }).catch(function () { if (U) U.toast(link); });
    } else if (U) {
      U.toast(link);
    }
  }
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(s).padStart(2, '0');
  }
  function wsUrl() {
    var cfg = window.UFQ_CONFIG || {};
    if (!cfg.url || !cfg.key) return '';
    return cfg.url.replace(/^http/, 'ws') + '/realtime/v1/websocket?apikey=' + encodeURIComponent(cfg.key) + '&vsn=1.0.0';
  }

  function resolveIdentity() {
    var user = U && U.user ? U.user() : null;
    var uid = (user && user.id) ? user.id : ('anon-' + Math.random().toString(36).slice(2, 8));
    myId = uid + '-' + Math.random().toString(36).slice(2, 6);
    var meta = (user && user.user_metadata) || {};
    myName = meta.full_name || meta.name || (user && user.email ? user.email.split('@')[0] : 'Student');
    if (U && U.friends && U.friends.last) {
      var f = U.friends.last();
      if (f && f.nick) myName = f.nick;
    }
    if (U && U.friends && U.friends.onUpdate) {
      U.friends.onUpdate(function (d) {
        if (d && d.nick) {
          myName = d.nick;
          if (call) sendRoom('state', myState());
        }
      });
    }
  }

  /* ---------------- Lobby Realtime (Public Rooms Directory) ---------------- */
  function connectLobby() {
    var url = wsUrl();
    if (!url || lobbyWs) return;
    try {
      var ws = new WebSocket(url);
      lobbyWs = ws;
      var ref = 1;
      ws.onopen = function () {
        if (lobbyWs !== ws) return;
        ws.send(JSON.stringify({
          topic: 'realtime:livechat:lobby',
          event: 'phx_join',
          payload: { config: { broadcast: { self: false } } },
          ref: String(ref++)
        }));
        lobbyHb = setInterval(function () {
          if (ws.readyState === 1) ws.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(ref++) }));
        }, 25000);
      };
      ws.onmessage = function (ev) {
        try {
          var m = JSON.parse(ev.data);
          if (m.event === 'broadcast' && m.payload && m.payload.event === 'room_ping') {
            var p = m.payload.payload || {};
            if (!p.code) return;
            if (p.closed) delete publicRooms[p.code];
            else publicRooms[p.code] = { code: p.code, title: p.title || 'Ufq Live Meeting', host: p.host || 'Host', count: p.count || 1, ts: Date.now() };
            if (!green && !call) renderLobbyRooms();
          }
        } catch (e) { /* ignore */ }
      };
      ws.onclose = function () {
        clearInterval(lobbyHb); lobbyHb = null;
        if (lobbyWs === ws) lobbyWs = null;
      };
    } catch (e) { /* ignore */ }
  }
  function sendLobbyPing(closed) {
    if (!call || call.visibility !== 'public') return;
    if (!lobbyWs) connectLobby();
    if (lobbyWs && lobbyWs.readyState === 1) {
      lobbyWs.send(JSON.stringify({
        topic: 'realtime:livechat:lobby',
        event: 'broadcast',
        payload: {
          type: 'broadcast',
          event: 'room_ping',
          payload: closed
            ? { code: call.code, closed: true }
            : { code: call.code, title: call.title, host: myName, count: 1 + Object.keys(call.peers).length }
        }
      }));
    }
  }

  /* ---------------- Lobby UI ---------------- */
  var roomsGridEl = null;
  function renderLobby() {
    box.textContent = '';
    var hero = el('section', 'lchero');

    /* Start meeting card */
    var startCard = el('div', 'lccard dark');
    startCard.appendChild(el('span', 'cap', 'Google Meet uslubida'));
    startCard.appendChild(el('h2', '', 'Yangi jonli uchrashuv boshlash'));
    startCard.appendChild(el('p', '', 'Video, ovoz, ekran ulashish, jonli chat va reaksiyalar. Hech qanday tashqi akkaunt shart emas.'));

    var titleInp = el('input', 'lcinp');
    titleInp.placeholder = 'Uchrashuv nomi (ixtiyoriy, masalan: SAT Speaking)…';
    titleInp.setAttribute('aria-label', 'Meeting title');

    var vis = 'public';
    var visBar = el('div', 'lcvis');
    [['public', 'Ochiq (Public)'], ['private', 'Yopiq (Private)']].forEach(function (v) {
      var b = btn(v[1], '', function () {
        vis = v[0];
        Array.prototype.forEach.call(visBar.children, function (c) { c.setAttribute('aria-pressed', c.dataset.v === vis ? 'true' : 'false'); });
      });
      b.dataset.v = v[0];
      b.setAttribute('aria-pressed', v[0] === vis ? 'true' : 'false');
      visBar.appendChild(b);
    });

    var startBtn = btn('Uchrashuv yaratish', 'lcbtn red', function () {
      openGreenRoom(genCode(), titleInp.value.trim() || 'Ufq Live Meeting', vis, true);
    });
    startCard.appendChild(titleInp);
    startCard.appendChild(visBar);
    startCard.appendChild(startBtn);

    /* Join by code card */
    var joinCard = el('div', 'lccard');
    joinCard.appendChild(el('span', 'cap', 'Kod yoki havola'));
    joinCard.appendChild(el('h2', '', 'Uchrashuvga qo‘shilish'));
    joinCard.appendChild(el('p', '', 'Do‘stingiz yuborgan kodni (masalan, abc-defg-hij) yoki uchrashuv havolasini kiriting.'));
    var jForm = el('form', 'lcrow');
    var codeInp = el('input', 'lcinp');
    codeInp.placeholder = 'Kod yoki havola kiriting…';
    codeInp.setAttribute('aria-label', 'Meeting code or link');
    var joinBtn = el('button', 'lcbtn navy', 'Qo‘shilish');
    joinBtn.type = 'submit';
    jForm.appendChild(codeInp);
    jForm.appendChild(joinBtn);
    jForm.onsubmit = function (e) {
      e.preventDefault();
      var code = parseCode(codeInp.value);
      if (code.length < 3) { if (U) U.toast('To‘g‘ri uchrashuv kodini kiriting.'); return; }
      openGreenRoom(code, 'Live Meeting', 'private', false);
    };
    joinCard.appendChild(jForm);

    hero.appendChild(startCard);
    hero.appendChild(joinCard);
    box.appendChild(hero);

    /* Active public rooms */
    var sec = el('section', 'lcsec');
    var head = el('div', 'lcsec-head');
    head.appendChild(el('h3', '', 'Hozir ochiq uchrashuvlar'));
    roomsGridEl = el('div', 'lcrooms');
    sec.appendChild(head);
    sec.appendChild(roomsGridEl);
    box.appendChild(sec);
    renderLobbyRooms();

    connectLobby();
    clearInterval(lobbyTimer);
    lobbyTimer = setInterval(function () {
      var now = Date.now(), changed = false;
      Object.keys(publicRooms).forEach(function (k) {
        if (now - publicRooms[k].ts > 14000) { delete publicRooms[k]; changed = true; }
      });
      if (changed && !green && !call) renderLobbyRooms();
    }, 5000);
  }

  function renderLobbyRooms() {
    if (!roomsGridEl) return;
    roomsGridEl.textContent = '';
    var keys = Object.keys(publicRooms);
    if (!keys.length) {
      roomsGridEl.appendChild(el('p', 'lcempty', 'Hozircha ochiq xonalar yo‘q. Yuqoridan “Uchrashuv yaratish” tugmasini bosing va havolani do‘stlaringizga yuboring.'));
      return;
    }
    keys.forEach(function (k) {
      var r = publicRooms[k];
      var card = btn('', 'lcroom', function () {
        openGreenRoom(r.code, r.title, 'public', false);
      });
      var top = el('div', 'lcroom-top');
      top.appendChild(el('span', 'lclivepill', 'Live'));
      top.appendChild(el('span', '', r.count + ' ishtirokchi'));
      card.appendChild(top);
      card.appendChild(el('b', '', r.title));
      card.appendChild(el('span', '', 'Host: ' + r.host + ' · Kod: ' + r.code));
      roomsGridEl.appendChild(card);
    });
  }

  /* ---------------- Pre-Join Green Room ---------------- */
  function stopStream(stream) {
    if (!stream) return;
    try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* ignore */ }
  }

  function openGreenRoom(code, title, visibility, isHost) {
    if (green) closeGreenRoom(true);
    green = {
      code: code,
      title: title || 'Ufq Live Meeting',
      visibility: visibility || 'private',
      isHost: !!isHost,
      stream: null,
      micOn: true,
      camOn: true,
      audioCtx: null,
      raf: 0
    };
    renderGreenRoom();
    acquireGreenMedia();
  }

  function acquireGreenMedia() {
    if (!green || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (green) { green.micOn = false; green.camOn = false; updateGreenPreview(); }
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: true, video: { width: { ideal: 1280 }, height: { ideal: 720 } } })
      .then(function (s) {
        if (!green) { stopStream(s); return; }
        green.stream = s;
        green.micOn = s.getAudioTracks().length > 0;
        green.camOn = s.getVideoTracks().length > 0;
        updateGreenPreview();
        startGreenMeter();
      })
      .catch(function () {
        /* Try audio-only fallback */
        navigator.mediaDevices.getUserMedia({ audio: true, video: false })
          .then(function (s) {
            if (!green) { stopStream(s); return; }
            green.stream = s;
            green.micOn = s.getAudioTracks().length > 0;
            green.camOn = false;
            updateGreenPreview();
            startGreenMeter();
          })
          .catch(function () {
            if (!green) return;
            green.micOn = false; green.camOn = false;
            updateGreenPreview();
          });
      });
  }

  function startGreenMeter() {
    if (!green || !green.stream || !green.stream.getAudioTracks().length) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      var ctx = new AC();
      var src = ctx.createMediaStreamSource(green.stream);
      var an = ctx.createAnalyser(); an.fftSize = 256;
      src.connect(an);
      var data = new Uint8Array(an.frequencyBinCount);
      green.audioCtx = ctx;
      var step = function () {
        if (!green) return;
        an.getByteFrequencyData(data);
        var sum = 0;
        for (var i = 0; i < data.length; i++) sum += data[i];
        var pct = green.micOn ? Math.min(100, Math.round((sum / data.length) * 1.8)) : 0;
        if (green.meterEl) green.meterEl.style.width = pct + '%';
        green.raf = requestAnimationFrame(step);
      };
      green.raf = requestAnimationFrame(step);
    } catch (e) { /* ignore */ }
  }

  function updateGreenPreview() {
    if (!green || !green.previewEl) return;
    green.previewEl.textContent = '';
    var hasVideo = green.stream && green.stream.getVideoTracks().length > 0 && green.camOn;
    if (hasVideo) {
      var v = document.createElement('video');
      v.muted = true; v.autoplay = true; v.playsInline = true;
      v.srcObject = green.stream;
      green.previewEl.appendChild(v);
    } else {
      green.previewEl.appendChild(el('div', 'lcav', initials(myName)));
    }
    if (green.micBtn) {
      green.micBtn.textContent = green.micOn ? '🎙️ Mikrofon yoniq' : '🔇 Mikrofon o‘chiq';
      green.micBtn.className = 'lcbtn ' + (green.micOn ? 'glass' : 'red');
    }
    if (green.camBtn) {
      green.camBtn.textContent = green.camOn ? '📹 Kamera yoniq' : '📷 Kamera o‘chiq';
      green.camBtn.className = 'lcbtn ' + (green.camOn ? 'glass' : 'red');
    }
  }

  function closeGreenRoom(keepStream) {
    if (!green) return;
    cancelAnimationFrame(green.raf);
    if (green.audioCtx) { try { green.audioCtx.close(); } catch (e) {} }
    if (!keepStream) stopStream(green.stream);
    green = null;
  }

  function renderGreenRoom() {
    box.textContent = '';
    var wrap = el('section', 'lcgreen');
    var prevBox = el('div', 'lcpreview');
    var mediaArea = el('div'); mediaArea.style.width = '100%'; mediaArea.style.height = '100%'; mediaArea.style.display = 'grid'; mediaArea.style.placeItems = 'center';
    prevBox.appendChild(mediaArea);
    green.previewEl = mediaArea;

    var meter = el('div', 'lcmeter');
    meter.appendChild(el('span', '', '🎙️'));
    var mbar = el('div', 'lcmeter-bar');
    var fill = el('i'); mbar.appendChild(fill);
    meter.appendChild(mbar);
    green.meterEl = fill;
    prevBox.appendChild(meter);

    var ctrls = el('div', 'lcprectrls');
    green.micBtn = btn('🎙️ Mikrofon', 'lcbtn glass', function () {
      if (!green.stream || !green.stream.getAudioTracks().length) {
        if (U) U.toast('Mikrofon ruxsati berilmagan — faqat chat/tinglash rejimida kirishingiz mumkin.');
        return;
      }
      green.micOn = !green.micOn;
      green.stream.getAudioTracks().forEach(function (t) { t.enabled = green.micOn; });
      updateGreenPreview();
    });
    green.camBtn = btn('📹 Kamera', 'lcbtn glass', function () {
      if (!green.stream || !green.stream.getVideoTracks().length) {
        if (U) U.toast('Kamera topilmadi yoki ruxsat berilmagan.');
        return;
      }
      green.camOn = !green.camOn;
      green.stream.getVideoTracks().forEach(function (t) { t.enabled = green.camOn; });
      updateGreenPreview();
    });
    ctrls.appendChild(green.micBtn);
    ctrls.appendChild(green.camBtn);
    prevBox.appendChild(ctrls);

    var info = el('div', 'lcgreen-info');
    info.appendChild(el('span', 'cap', 'Uchrashuvga tayyorgarlik'));
    info.appendChild(el('h2', '', green.title));
    var codeChip = el('div', 'lccodechip');
    codeChip.appendChild(el('span', '', 'Kod: ' + green.code));
    codeChip.appendChild(btn('Havolani nusxalash', 'lcbtn glass', function () { copyLink(green.code); }));
    info.appendChild(codeChip);
    info.appendChild(el('p', '', 'Kamera yoki mikrofonsiz ham “Hozir qo‘shilish” tugmasini bosib chat va ovozli suhbatga kirishingiz mumkin.'));

    var actions = el('div', 'lcrow');
    actions.appendChild(btn('Hozir qo‘shilish', 'lcbtn red', function () {
      var g = green;
      closeGreenRoom(true);
      startCall(g);
    }));
    actions.appendChild(btn('Orqaga', 'lcbtn glass', function () {
      closeGreenRoom(false);
      renderLobby();
    }));
    info.appendChild(actions);

    wrap.appendChild(prevBox);
    wrap.appendChild(info);
    box.appendChild(wrap);
    updateGreenPreview();
  }

  /* ---------------- Active Google Meet Stage ---------------- */
  function myState() {
    if (!call) return {};
    return {
      id: myId,
      name: myName,
      mic: call.micOn,
      cam: call.camOn,
      screen: !!call.screenStream,
      hand: call.handOn
    };
  }

  function startCall(g) {
    if (call) leaveCall(true);
    call = {
      code: g.code,
      title: g.title,
      visibility: g.visibility,
      isHost: g.isHost,
      localStream: g.stream || null,
      screenStream: null,
      micOn: !!g.micOn,
      camOn: !!g.camOn,
      handOn: false,
      peers: {},      /* peerId -> { id, name, mic, cam, screen, hand, pc, stream, makingOffer, ignoreOffer, isSettingRemoteAnswerPending, lastSeen, speaking } */
      msgs: [],
      unread: 0,
      panel: '',      /* '', 'chat', 'people' */
      trayOpen: false,
      pinnedId: '',
      startedAt: Date.now(),
      ws: null,
      hb: null,
      helloTimer: null,
      tickTimer: null,
      audioCtx: null,
      analysers: {}
    };
    try { history.replaceState(history.state, '', '/live-chat?room=' + encodeURIComponent(call.code)); } catch (e) { /* ignore */ }
    buildStage();
    connectRoomWS();
    setupAudioAnalysis(myId, call.localStream);
    if (call.visibility === 'public') { connectLobby(); sendLobbyPing(false); }
  }

  function buildStage() {
    var st = el('div', 'lcstage');
    call.stage = st;

    /* Top bar */
    var top = el('div', 'lctop');
    var left = el('div', 'lctop-left');
    left.appendChild(el('span', 'lctop-title', call.title));
    var copyBtn = btn('🔗 ' + call.code, 'lcpill', function () { copyLink(call.code); });
    copyBtn.title = 'Uchrashuv havolasini nusxalash';
    left.appendChild(copyBtn);
    call.timerEl = el('span', 'lcpill', '00:00');
    left.appendChild(call.timerEl);
    left.appendChild(el('span', 'lcpill', call.visibility === 'public' ? 'Public' : 'Private'));
    top.appendChild(left);
    st.appendChild(top);

    /* Body: Video Grid + Side Panel */
    var body = el('div', 'lcbody');
    var gw = el('div', 'lcgrid-wrap');
    call.gridEl = el('div', 'lcgrid');
    gw.appendChild(call.gridEl);
    body.appendChild(gw);

    call.panelEl = el('aside', 'lcpanel');
    call.panelEl.hidden = true;
    body.appendChild(call.panelEl);
    st.appendChild(body);

    /* Floating reactions sky */
    call.skyEl = el('div', 'lcsky');
    st.appendChild(call.skyEl);

    /* Emoji reaction tray */
    var tray = el('div', 'lctray');
    tray.hidden = true;
    EMOJIS.forEach(function (em) {
      tray.appendChild(btn(em, 'lcemo', function () { sendReaction(em); }));
    });
    call.trayEl = tray;
    st.appendChild(tray);

    /* Bottom Google Meet control bar */
    var bar = el('div', 'lcbar');
    call.micBtn = btn('🎙️', 'lcctrl', toggleMic); call.micBtn.title = 'Mikrofon'; call.micBtn.setAttribute('aria-label', 'Toggle microphone');
    call.camBtn = btn('📹', 'lcctrl', toggleCam); call.camBtn.title = 'Kamera'; call.camBtn.setAttribute('aria-label', 'Toggle camera');
    call.scrBtn = btn('🖥️', 'lcctrl', toggleScreen); call.scrBtn.title = 'Ekran ulashish'; call.scrBtn.setAttribute('aria-label', 'Share screen');
    call.handBtn = btn('✋', 'lcctrl', toggleHand); call.handBtn.title = 'Qo‘l ko‘tarish'; call.handBtn.setAttribute('aria-label', 'Raise hand');
    call.reactBtn = btn('😊', 'lcctrl', function () {
      call.trayOpen = !call.trayOpen;
      call.trayEl.hidden = !call.trayOpen;
      call.reactBtn.setAttribute('aria-pressed', call.trayOpen ? 'true' : 'false');
    });
    call.reactBtn.title = 'Reaksiyalar'; call.reactBtn.setAttribute('aria-label', 'Reactions');

    call.chatBtn = btn('💬', 'lcctrl', function () { togglePanel('chat'); });
    call.chatBtn.title = 'Jonli chat'; call.chatBtn.setAttribute('aria-label', 'Toggle chat');
    call.chatDot = el('span', 'lcdot', '0'); call.chatDot.hidden = true;
    call.chatBtn.appendChild(call.chatDot);

    call.pplBtn = btn('👥', 'lcctrl', function () { togglePanel('people'); });
    call.pplBtn.title = 'Ishtirokchilar'; call.pplBtn.setAttribute('aria-label', 'Participants');
    call.pplDot = el('span', 'lcdot', '1'); call.pplDot.style.background = '#003049';
    call.pplBtn.appendChild(call.pplDot);

    var hangBtn = btn('📞 Chiqish', 'lcctrl hang', function () { leaveCall(false); });
    hangBtn.setAttribute('aria-label', 'Leave meeting');

    [call.micBtn, call.camBtn, call.scrBtn, call.handBtn, call.reactBtn, call.chatBtn, call.pplBtn, hangBtn].forEach(function (b) { bar.appendChild(b); });
    st.appendChild(bar);

    document.body.appendChild(st);
    syncControlButtons();
    renderGrid();

    call.tickTimer = setInterval(function () {
      if (!call) return;
      call.timerEl.textContent = fmtTime((Date.now() - call.startedAt) / 1000);
      var now = Date.now(), stale = false;
      Object.keys(call.peers).forEach(function (pid) {
        if (now - call.peers[pid].lastSeen > 18000) {
          removePeer(pid);
          stale = true;
        }
      });
      if (stale) { renderGrid(); if (call.panel === 'people') renderPanel(); }
    }, 1000);
  }

  function syncControlButtons() {
    if (!call) return;
    call.micBtn.textContent = call.micOn ? '🎙️' : '🔇';
    call.micBtn.className = 'lcctrl' + (call.micOn ? '' : ' off');
    call.camBtn.textContent = call.camOn ? '📹' : '📷';
    call.camBtn.className = 'lcctrl' + (call.camOn ? '' : ' off');
    call.scrBtn.setAttribute('aria-pressed', call.screenStream ? 'true' : 'false');
    call.handBtn.setAttribute('aria-pressed', call.handOn ? 'true' : 'false');
    call.chatBtn.setAttribute('aria-pressed', call.panel === 'chat' ? 'true' : 'false');
    call.pplBtn.setAttribute('aria-pressed', call.panel === 'people' ? 'true' : 'false');
    call.pplDot.textContent = String(1 + Object.keys(call.peers).length);
    if (call.unread > 0 && call.panel !== 'chat') {
      call.chatDot.hidden = false;
      call.chatDot.textContent = call.unread > 9 ? '9+' : String(call.unread);
    } else {
      call.chatDot.hidden = true;
    }
  }

  /* ---------------- Media Controls ---------------- */
  function toggleMic() {
    if (!call) return;
    var tracks = call.localStream ? call.localStream.getAudioTracks() : [];
    if (tracks.length) {
      call.micOn = !call.micOn;
      tracks.forEach(function (t) { t.enabled = call.micOn; });
      syncControlButtons();
      renderGrid();
      sendRoom('state', myState());
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (U) U.toast('Brauzer mikrofonni qo‘llab-quvvatlamaydi.');
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) {
      if (!call) { stopStream(s); return; }
      var t = s.getAudioTracks()[0];
      if (!call.localStream) call.localStream = new MediaStream();
      call.localStream.addTrack(t);
      call.micOn = true;
      Object.keys(call.peers).forEach(function (pid) {
        var pc = call.peers[pid].pc;
        if (pc) pc.addTrack(t, call.localStream);
      });
      setupAudioAnalysis(myId, call.localStream);
      syncControlButtons();
      renderGrid();
      sendRoom('state', myState());
    }).catch(function () { if (U) U.toast('Mikrofon ruxsati berilmadi.'); });
  }

  function toggleCam() {
    if (!call) return;
    var tracks = call.localStream ? call.localStream.getVideoTracks() : [];
    if (tracks.length) {
      call.camOn = !call.camOn;
      tracks.forEach(function (t) { t.enabled = call.camOn; });
      syncControlButtons();
      renderGrid();
      sendRoom('state', myState());
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (U) U.toast('Brauzer kamerani qo‘llab-quvvatlamaydi.');
      return;
    }
    navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } } }).then(function (s) {
      if (!call) { stopStream(s); return; }
      var t = s.getVideoTracks()[0];
      if (!call.localStream) call.localStream = new MediaStream();
      call.localStream.addTrack(t);
      call.camOn = true;
      Object.keys(call.peers).forEach(function (pid) {
        var pc = call.peers[pid].pc;
        if (!pc) return;
        var sender = pc.getSenders().filter(function (sn) { return sn.track && sn.track.kind === 'video'; })[0];
        if (sender && !call.screenStream) sender.replaceTrack(t);
        else if (!sender) pc.addTrack(t, call.localStream);
      });
      syncControlButtons();
      renderGrid();
      sendRoom('state', myState());
    }).catch(function () { if (U) U.toast('Kamera topilmadi yoki ruxsat berilmadi.'); });
  }

  function stopScreenShare() {
    if (!call || !call.screenStream) return;
    stopStream(call.screenStream);
    call.screenStream = null;
    var camTrack = call.localStream && call.localStream.getVideoTracks()[0] ? call.localStream.getVideoTracks()[0] : null;
    Object.keys(call.peers).forEach(function (pid) {
      var pc = call.peers[pid].pc;
      if (!pc) return;
      pc.getSenders().forEach(function (s) {
        if (s.track && s.track.kind === 'video') s.replaceTrack(camTrack);
      });
    });
    syncControlButtons();
    renderGrid();
    sendRoom('state', myState());
  }

  function toggleScreen() {
    if (!call) return;
    if (call.screenStream) { stopScreenShare(); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      if (U) U.toast('Bu qurilmada ekran ulashish qo‘llab-quvvatlanmaydi.');
      return;
    }
    navigator.mediaDevices.getDisplayMedia({ video: true, audio: false }).then(function (s) {
      if (!call) { stopStream(s); return; }
      call.screenStream = s;
      var scrTrack = s.getVideoTracks()[0];
      scrTrack.onended = function () { stopScreenShare(); };
      Object.keys(call.peers).forEach(function (pid) {
        var pc = call.peers[pid].pc;
        if (!pc) return;
        var sender = pc.getSenders().filter(function (sn) { return sn.track && sn.track.kind === 'video'; })[0];
        if (sender) sender.replaceTrack(scrTrack);
        else pc.addTrack(scrTrack, s);
      });
      syncControlButtons();
      renderGrid();
      sendRoom('state', myState());
    }).catch(function () { /* cancelled */ });
  }

  function toggleHand() {
    if (!call) return;
    call.handOn = !call.handOn;
    syncControlButtons();
    renderGrid();
    sendRoom('state', myState());
    if (call.handOn) sendReaction('✋');
  }

  /* ---------------- Audio Speaker Detection ---------------- */
  function setupAudioAnalysis(id, stream) {
    if (!call || !stream || !stream.getAudioTracks().length) return;
    try {
      if (!call.audioCtx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        call.audioCtx = new AC();
      }
      var src = call.audioCtx.createMediaStreamSource(stream);
      var an = call.audioCtx.createAnalyser();
      an.fftSize = 256;
      src.connect(an);
      call.analysers[id] = { an: an, data: new Uint8Array(an.frequencyBinCount) };
      if (!call.speakTimer) {
        call.speakTimer = setInterval(function () {
          if (!call) return;
          Object.keys(call.analysers).forEach(function (k) {
            var item = call.analysers[k];
            item.an.getByteFrequencyData(item.data);
            var sum = 0;
            for (var i = 0; i < item.data.length; i++) sum += item.data[i];
            var avg = sum / item.data.length;
            var muted = k === myId ? !call.micOn : (call.peers[k] ? !call.peers[k].mic : true);
            var speaking = !muted && avg > 16;
            var tile = call.gridEl && call.gridEl.querySelector('[data-pid="' + k + '"]');
            if (tile) tile.classList.toggle('speaking', speaking);
          });
        }, 180);
      }
    } catch (e) { /* ignore */ }
  }

  /* ---------------- Video Grid ---------------- */
  function buildTile(p) {
    var tile = el('div', 'lctile' + (p.isMe && !p.screen ? ' mirror' : '') + (p.screen ? ' screen' : '') + (call.pinnedId === p.id ? ' pinned' : ''));
    tile.dataset.pid = p.id;
    tile.title = call.pinnedId === p.id ? 'Kichraytirish' : 'Kattalashtirish (Pin)';
    tile.onclick = function () {
      call.pinnedId = call.pinnedId === p.id ? '' : p.id;
      renderGrid();
    };

    var showVideo = (p.screen && p.stream) || (p.cam && p.stream && p.stream.getVideoTracks().length > 0);
    if (showVideo) {
      var v = document.createElement('video');
      v.autoplay = true;
      v.playsInline = true;
      v.muted = !!p.isMe;
      v.srcObject = p.stream;
      tile.appendChild(v);
    } else {
      tile.appendChild(el('div', 'lcav', initials(p.name)));
      /* Keep hidden audio element for remote audio-only peers */
      if (!p.isMe && p.stream && p.stream.getAudioTracks().length > 0) {
        var a = document.createElement('audio');
        a.autoplay = true;
        a.srcObject = p.stream;
        tile.appendChild(a);
      }
    }

    var bar = el('div', 'lctile-bar');
    bar.appendChild(el('span', 'lctile-name', (p.isMe ? p.name + ' (Siz)' : p.name) + (p.screen ? ' · Ekran' : '')));
    var badges = el('div', 'lctile-badges');
    if (p.hand) badges.appendChild(el('span', 'lcbadge hand', '✋'));
    if (!p.mic) badges.appendChild(el('span', 'lcbadge muted', '🔇'));
    bar.appendChild(badges);
    tile.appendChild(bar);
    return tile;
  }

  function renderGrid() {
    if (!call || !call.gridEl) return;
    call.gridEl.textContent = '';
    var list = [{
      id: myId,
      name: myName,
      mic: call.micOn,
      cam: call.camOn,
      screen: !!call.screenStream,
      hand: call.handOn,
      stream: call.screenStream || call.localStream,
      isMe: true
    }];
    Object.keys(call.peers).forEach(function (pid) {
      var p = call.peers[pid];
      list.push({
        id: pid,
        name: p.name || 'Student',
        mic: !!p.mic,
        cam: !!p.cam,
        screen: !!p.screen,
        hand: !!p.hand,
        stream: p.stream || null,
        isMe: false
      });
    });
    if (call.pinnedId && !list.some(function (x) { return x.id === call.pinnedId; })) call.pinnedId = '';
    if (call.pinnedId) {
      list.sort(function (a, b) { return a.id === call.pinnedId ? -1 : b.id === call.pinnedId ? 1 : 0; });
    }
    call.gridEl.dataset.n = String(list.length);
    call.gridEl.dataset.pinned = call.pinnedId ? '1' : '0';
    list.forEach(function (p) { call.gridEl.appendChild(buildTile(p)); });
    syncControlButtons();
  }

  /* ---------------- Side Panels (Chat & People) ---------------- */
  function togglePanel(name) {
    if (!call) return;
    call.panel = call.panel === name ? '' : name;
    if (call.panel === 'chat') call.unread = 0;
    syncControlButtons();
    renderPanel();
  }

  function renderPanel() {
    if (!call || !call.panelEl) return;
    var p = call.panelEl;
    if (!call.panel) { p.hidden = true; p.textContent = ''; return; }
    p.hidden = false;
    p.textContent = '';

    var head = el('div', 'lcpanel-head');
    head.appendChild(el('b', '', call.panel === 'chat' ? 'Jonli chat' : 'Ishtirokchilar (' + (1 + Object.keys(call.peers).length) + ')'));
    head.appendChild(btn('✕', 'lcbtn glass', function () { togglePanel(call.panel); }));
    p.appendChild(head);

    if (call.panel === 'chat') {
      call.feedEl = el('div', 'lcfeed');
      renderChatFeed();
      p.appendChild(call.feedEl);

      var form = el('form', 'lccomp');
      var inp = el('input');
      inp.placeholder = 'Xabar yozing…';
      inp.setAttribute('aria-label', 'Chat message');
      var sendB = el('button', 'lcbtn red', 'Yuborish');
      sendB.type = 'submit';
      sendB.style.minHeight = '40px';
      form.appendChild(inp);
      form.appendChild(sendB);
      form.onsubmit = function (e) {
        e.preventDefault();
        var txt = inp.value.trim();
        if (!txt) return;
        inp.value = '';
        var msg = { id: myId + '-' + Date.now(), senderId: myId, name: myName, text: txt, time: new Date().toTimeString().slice(0, 5) };
        call.msgs.push(msg);
        renderChatFeed();
        sendRoom('chat', msg);
      };
      p.appendChild(form);
      setTimeout(function () { inp.focus(); }, 30);
    } else {
      var list = el('div', 'lcplist');
      var copyRow = btn('🔗 Taklif havolasini nusxalash', 'lcbtn glass', function () { copyLink(call.code); });
      copyRow.style.width = '100%';
      list.appendChild(copyRow);

      function personRow(name, mic, cam, hand, isMe) {
        var row = el('div', 'lcperson');
        row.appendChild(el('div', 'lcav', initials(name)));
        var meta = el('div', 'lcperson-meta');
        meta.appendChild(el('b', '', name + (isMe ? ' (Siz)' : '')));
        meta.appendChild(el('span', '', (mic ? 'Mikrofon yoniq' : 'Ovoz o‘chiq') + (cam ? ' · Kamera yoniq' : '')));
        row.appendChild(meta);
        if (hand) row.appendChild(el('span', '', '✋'));
        return row;
      }
      list.appendChild(personRow(myName, call.micOn, call.camOn, call.handOn, true));
      Object.keys(call.peers).forEach(function (pid) {
        var pr = call.peers[pid];
        list.appendChild(personRow(pr.name || 'Student', pr.mic, pr.cam, pr.hand, false));
      });
      p.appendChild(list);
    }
  }

  function renderChatFeed() {
    if (!call || !call.feedEl) return;
    call.feedEl.textContent = '';
    if (!call.msgs.length) {
      var hint = el('p', '', 'Hozircha xabarlar yo‘q. Suhbatni boshlang!');
      hint.style.opacity = '.6'; hint.style.fontSize = '13.5px'; hint.style.textAlign = 'center'; hint.style.margin = '24px 0';
      call.feedEl.appendChild(hint);
      return;
    }
    call.msgs.forEach(function (m) {
      var row = el('div', 'lcmsg' + (m.senderId === myId ? ' mine' : ''));
      var b = el('b', '', m.name);
      b.appendChild(el('small', '', m.time || ''));
      row.appendChild(b);
      row.appendChild(el('span', '', m.text));
      call.feedEl.appendChild(row);
    });
    call.feedEl.scrollTop = call.feedEl.scrollHeight;
  }

  /* ---------------- Floating Reactions ---------------- */
  function floatEmoji(emoji, senderName) {
    if (!call || !call.skyEl) return;
    var f = el('div', 'lcfloat');
    f.style.left = (12 + Math.random() * 76) + '%';
    f.style.setProperty('--drift', (Math.random() * 70 - 35).toFixed(0) + 'px');
    f.appendChild(el('span', '', emoji));
    if (senderName) f.appendChild(el('small', '', senderName));
    call.skyEl.appendChild(f);
    setTimeout(function () { f.remove(); }, 3300);
  }

  function sendReaction(emoji) {
    if (!call) return;
    floatEmoji(emoji, 'Siz');
    sendRoom('react', { emoji: emoji, name: myName });
    call.trayOpen = false;
    call.trayEl.hidden = true;
    call.reactBtn.setAttribute('aria-pressed', 'false');
  }

  /* ---------------- WebRTC + Supabase Realtime Signaling ---------------- */
  function connectRoomWS() {
    var url = wsUrl();
    if (!url || !call) return;
    var c = call, ref = 1;
    var ws = new WebSocket(url);
    c.ws = ws;
    ws.onopen = function () {
      if (call !== c) { ws.close(); return; }
      ws.send(JSON.stringify({
        topic: 'realtime:livechat:' + c.code,
        event: 'phx_join',
        payload: { config: { broadcast: { self: false } } },
        ref: String(ref++)
      }));
      sendRoom('hello', myState());
      c.hb = setInterval(function () {
        if (ws.readyState === 1) ws.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(ref++) }));
      }, 25000);
      c.helloTimer = setInterval(function () {
        if (call === c) {
          sendRoom('hello', myState());
          if (c.visibility === 'public') sendLobbyPing(false);
        }
      }, 4500);
    };
    ws.onmessage = function (ev) {
      if (call !== c) return;
      try {
        var m = JSON.parse(ev.data);
        if (m.event !== 'broadcast' || !m.payload) return;
        var evName = m.payload.event, p = m.payload.payload || {};
        if (evName === 'hello' && p.id && p.id !== myId) onPeerHello(p);
        else if (evName === 'state' && p.id && p.id !== myId) onPeerState(p);
        else if (evName === 'bye' && p.id && p.id !== myId) { removePeer(p.id); renderGrid(); if (c.panel === 'people') renderPanel(); }
        else if (evName === 'sdp' && p.to === myId) onSdp(p);
        else if (evName === 'ice' && p.to === myId) onIce(p);
        else if (evName === 'chat' && p.senderId !== myId) {
          c.msgs.push(p);
          if (c.panel === 'chat') renderChatFeed();
          else { c.unread++; syncControlButtons(); }
        } else if (evName === 'react' && p.emoji) {
          floatEmoji(p.emoji, p.name || '');
        }
      } catch (e) { /* ignore */ }
    };
    ws.onclose = function () { clearInterval(c.hb); clearInterval(c.helloTimer); };
  }

  function sendRoom(eventName, payload) {
    if (!call || !call.ws || call.ws.readyState !== 1) return;
    call.ws.send(JSON.stringify({
      topic: 'realtime:livechat:' + call.code,
      event: 'broadcast',
      payload: { type: 'broadcast', event: eventName, payload: payload || {} }
    }));
  }

  function ensurePeer(p) {
    if (!call || !p.id || p.id === myId) return null;
    var existing = call.peers[p.id];
    if (existing) {
      existing.lastSeen = Date.now();
      if (p.name) existing.name = p.name;
      return existing;
    }
    var peer = {
      id: p.id,
      name: p.name || 'Student',
      mic: !!p.mic,
      cam: !!p.cam,
      screen: !!p.screen,
      hand: !!p.hand,
      pc: null,
      stream: null,
      makingOffer: false,
      ignoreOffer: false,
      isSettingRemoteAnswerPending: false,
      lastSeen: Date.now()
    };
    call.peers[p.id] = peer;

    if (typeof RTCPeerConnection !== 'undefined') {
      var pc = new RTCPeerConnection(ICE);
      peer.pc = pc;
      var activeStream = call.screenStream || call.localStream;
      if (call.localStream) {
        call.localStream.getAudioTracks().forEach(function (t) { pc.addTrack(t, call.localStream); });
      }
      if (activeStream && activeStream.getVideoTracks().length) {
        pc.addTrack(activeStream.getVideoTracks()[0], activeStream);
      }
      pc.onicecandidate = function (e) {
        if (e.candidate) sendRoom('ice', { to: peer.id, from: myId, candidate: e.candidate });
      };
      pc.ontrack = function (e) {
        peer.stream = (e.streams && e.streams[0]) ? e.streams[0] : (peer.stream || new MediaStream());
        if (!e.streams || !e.streams[0]) peer.stream.addTrack(e.track);
        setupAudioAnalysis(peer.id, peer.stream);
        renderGrid();
      };
      pc.onnegotiationneeded = function () {
        if (peer.makingOffer) return;
        peer.makingOffer = true;
        pc.setLocalDescription().then(function () {
          sendRoom('sdp', { to: peer.id, from: myId, description: pc.localDescription });
        }).catch(function () { /* ignore */ }).then(function () { peer.makingOffer = false; });
      };
      pc.oniceconnectionstatechange = function () {
        if (pc.iceConnectionState === 'failed' && pc.restartIce) pc.restartIce();
      };
    }
    renderGrid();
    if (call.panel === 'people') renderPanel();
    return peer;
  }

  function onPeerHello(p) {
    var isNew = !call.peers[p.id];
    var peer = ensurePeer(p);
    if (!peer) return;
    peer.mic = !!p.mic; peer.cam = !!p.cam; peer.screen = !!p.screen; peer.hand = !!p.hand;
    if (isNew) {
      sendRoom('hello', myState());
      if (peer.pc && myId > p.id) {
        /* Impolite peer initiates offer if no track triggered negotiation */
        if (!call.localStream && !call.screenStream) {
          peer.pc.addTransceiver('audio', { direction: 'recvonly' });
          peer.pc.addTransceiver('video', { direction: 'recvonly' });
        }
      }
    }
    renderGrid();
  }

  function onPeerState(p) {
    var peer = ensurePeer(p);
    if (!peer) return;
    peer.mic = !!p.mic; peer.cam = !!p.cam; peer.screen = !!p.screen; peer.hand = !!p.hand;
    renderGrid();
    if (call.panel === 'people') renderPanel();
  }

  function onSdp(msg) {
    var peer = ensurePeer({ id: msg.from });
    if (!peer || !peer.pc || !msg.description) return;
    var pc = peer.pc, desc = msg.description;
    var polite = myId < peer.id;
    var readyForOffer = !peer.makingOffer && (pc.signalingState === 'stable' || peer.isSettingRemoteAnswerPending);
    var offerCollision = desc.type === 'offer' && !readyForOffer;
    peer.ignoreOffer = !polite && offerCollision;
    if (peer.ignoreOffer) return;

    peer.isSettingRemoteAnswerPending = desc.type === 'answer';
    pc.setRemoteDescription(desc).then(function () {
      peer.isSettingRemoteAnswerPending = false;
      if (desc.type === 'offer') {
        return pc.setLocalDescription().then(function () {
          sendRoom('sdp', { to: peer.id, from: myId, description: pc.localDescription });
        });
      }
    }).catch(function () { peer.isSettingRemoteAnswerPending = false; });
  }

  function onIce(msg) {
    var peer = call && call.peers[msg.from];
    if (!peer || !peer.pc || !msg.candidate) return;
    peer.pc.addIceCandidate(msg.candidate).catch(function () { /* ignore */ });
  }

  function removePeer(pid) {
    if (!call || !call.peers[pid]) return;
    var p = call.peers[pid];
    if (p.pc) { try { p.pc.close(); } catch (e) {} }
    delete call.analysers[pid];
    delete call.peers[pid];
  }

  function leaveCall(silent) {
    if (!call) return;
    var c = call;
    sendRoom('bye', { id: myId });
    if (c.visibility === 'public') sendLobbyPing(true);
    clearInterval(c.hb); clearInterval(c.helloTimer); clearInterval(c.tickTimer); clearInterval(c.speakTimer);
    if (c.ws) { try { c.ws.close(); } catch (e) {} }
    if (c.audioCtx) { try { c.audioCtx.close(); } catch (e) {} }
    Object.keys(c.peers).forEach(function (pid) { removePeer(pid); });
    stopStream(c.localStream);
    stopStream(c.screenStream);
    if (c.stage) c.stage.remove();
    call = null;
    try { history.replaceState(history.state, '', '/live-chat'); } catch (e) { /* ignore */ }
    if (!silent) renderLobby();
  }

  /* ---------------- Boot ---------------- */
  function mount() {
    box = document.getElementById('ufq-livechat');
    if (!box || box.closest('x-dc') || !window.Ufq) { setTimeout(mount, 80); return; }
    if (box.dataset.ready) return; box.dataset.ready = '1';
    U = window.Ufq;
    resolveIdentity();

    var wanted = parseCode(new URLSearchParams(location.search).get('room'));
    if (wanted && wanted.length >= 3) openGreenRoom(wanted, 'Live Meeting', 'private', false);
    else renderLobby();

    window.addEventListener('beforeunload', function () {
      if (call) {
        sendRoom('bye', { id: myId });
        if (call.visibility === 'public') sendLobbyPing(true);
      }
    });
  }

  mount();
})();
