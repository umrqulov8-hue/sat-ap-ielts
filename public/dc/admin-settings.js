/* Admin -> Settings: site_settings editor (ai_daily_limit, signups_open, maintenance).
   Mounts into #ufq-admin-settings whenever that tab is open. */
(function () {
  'use strict';

  var host = null;
  var state = {
    loading: false,
    saving: false,
    error: '',
    missing: false,
    aiLimit: 200,
    signupsOpen: true,
    maintOn: false,
    maintMsg: 'Ufq is undergoing scheduled maintenance. Please check back shortly.'
  };

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }

  function load() {
    if (!window.Ufq || !window.Ufq.rest) return;
    state.loading = true;
    state.error = '';
    state.missing = false;
    render();
    window.Ufq.rest('/rest/v1/site_settings?select=key,value')
      .then(function (rows) {
        state.loading = false;
        (rows || []).forEach(function (r) {
          var v = r.value || {};
          if (r.key === 'ai_daily_limit' && v.limit != null) state.aiLimit = Number(v.limit) || 200;
          if (r.key === 'signups_open' && typeof v.open === 'boolean') state.signupsOpen = v.open;
          if (r.key === 'maintenance') {
            state.maintOn = !!v.on;
            if (v.message) state.maintMsg = String(v.message);
          }
        });
        render();
      })
      .catch(function (err) {
        state.loading = false;
        var msg = String((err && err.message) || err || '');
        if (/404|PGRST20|42P01|relation.*does not exist/i.test(msg)) {
          state.missing = true;
          state.error = 'Run migration 20261215_v4_wave1.sql in Supabase to enable site settings.';
        } else {
          state.error = msg || 'Could not load site settings.';
        }
        render();
      });
  }

  function save() {
    if (!window.Ufq || !window.Ufq.rest || state.saving) return;
    var limitNum = Math.max(1, Math.min(5000, Math.round(Number(state.aiLimit) || 200)));
    state.aiLimit = limitNum;
    state.saving = true;
    render();
    var uid = (window.Ufq.user() || {}).id || null;
    var now = new Date().toISOString();
    var payload = [
      { key: 'ai_daily_limit', value: { limit: limitNum }, updated_by: uid, updated_at: now },
      { key: 'signups_open', value: { open: !!state.signupsOpen }, updated_by: uid, updated_at: now },
      { key: 'maintenance', value: { on: !!state.maintOn, message: String(state.maintMsg || '').trim() }, updated_by: uid, updated_at: now }
    ];
    window.Ufq.rest('/rest/v1/site_settings?on_conflict=key', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(payload)
    }).then(function () {
      state.saving = false;
      try { localStorage.removeItem('ufq_site_settings'); } catch (e) {}
      if (window.Ufq.adminLog) {
        window.Ufq.adminLog('updated site settings (signups=' + (state.signupsOpen ? 'open' : 'closed') + ', maintenance=' + (state.maintOn ? 'on' : 'off') + ', ai_limit=' + limitNum + ')', 'Settings');
      }
      if (window.Ufq.toast) window.Ufq.toast('Site settings saved.');
      render();
    }).catch(function (err) {
      state.saving = false;
      if (window.Ufq.toast) window.Ufq.toast((err && err.message) || 'Could not save site settings.');
      render();
    });
  }

  function render() {
    if (!host) return;
    host.textContent = '';

    var wrap = el('div');
    wrap.style.cssText = 'display:flex;flex-direction:column;gap:14px';

    if (state.error) {
      var errCard = el('div', 'acard');
      errCard.style.background = state.missing ? '#F6DDB0' : '#FBE3E5';
      errCard.style.color = state.missing ? '#780000' : '#C1121F';
      errCard.textContent = state.error;
      wrap.appendChild(errCard);
      host.appendChild(wrap);
      return;
    }

    var card = el('div', 'acard');
    card.style.cssText = 'display:flex;flex-direction:column;gap:18px;max-width:640px';

    var h = el('h3', 'srf', 'Site settings');
    h.style.cssText = 'margin:0;font-size:28px;line-height:1.1';
    card.appendChild(h);

    var limLab = el('label', 'flab', 'Daily AI limit per student');
    var limInp = el('input', 'ainp');
    limInp.type = 'number';
    limInp.min = '1';
    limInp.max = '5000';
    limInp.value = String(state.aiLimit);
    limInp.oninput = function () { state.aiLimit = limInp.value; };
    limLab.appendChild(limInp);
    card.appendChild(limLab);

    var sigRow = el('label');
    sigRow.style.cssText = 'display:flex;align-items:center;gap:10px;font-weight:600;color:#003049;cursor:pointer';
    var sigChk = el('input');
    sigChk.type = 'checkbox';
    sigChk.checked = !!state.signupsOpen;
    sigChk.onchange = function () { state.signupsOpen = sigChk.checked; };
    sigRow.appendChild(sigChk);
    sigRow.appendChild(el('span', '', 'Allow new sign-ups'));
    card.appendChild(sigRow);

    var mRow = el('label');
    mRow.style.cssText = 'display:flex;align-items:center;gap:10px;font-weight:600;color:#C1121F;cursor:pointer';
    var mChk = el('input');
    mChk.type = 'checkbox';
    mChk.checked = !!state.maintOn;
    mChk.onchange = function () { state.maintOn = mChk.checked; };
    mRow.appendChild(mChk);
    mRow.appendChild(el('span', '', 'Maintenance mode (blocks non-admin users)'));
    card.appendChild(mRow);

    var msgLab = el('label', 'flab', 'Maintenance message');
    var msgInp = el('textarea', 'ainp');
    msgInp.rows = 3;
    msgInp.value = state.maintMsg;
    msgInp.oninput = function () { state.maintMsg = msgInp.value; };
    msgLab.appendChild(msgInp);
    card.appendChild(msgLab);

    var actions = el('div');
    actions.style.cssText = 'display:flex;gap:10px;align-items:center';
    var saveBtn = el('button', 'btn', state.saving ? 'Saving…' : 'Save settings');
    saveBtn.type = 'button';
    saveBtn.disabled = state.saving || state.loading;
    saveBtn.onclick = save;
    actions.appendChild(saveBtn);
    card.appendChild(actions);

    wrap.appendChild(card);
    host.appendChild(wrap);
  }

  function mount() {
    var now = document.getElementById('ufq-admin-settings');
    if (now === host) return;
    host = now;
    if (host) load();
  }

  var obs = new MutationObserver(mount);
  obs.observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
