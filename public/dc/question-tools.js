/* Shared question tools (F1: Report question modal, F2: Save/Bookmark question).
   Exposes window.UfqQTools = { openReportModal(questionId), isSaved(questionId), toggleSave(questionId, btnEl) }. */
(function () {
  'use strict';

  var REASONS = ['Wrong answer key', 'Typo', 'Missing figure', 'Unclear', 'Other'];
  var savedSet = {};
  var loadedForUser = '';
  var loadingPromise = null;

  function isMissingTable(err) {
    var msg = String((err && err.message) || err || '');
    return (err && err.status === 404) || /PGRST20|42P01|relation.*does not exist|not found/i.test(msg);
  }

  function toast(msg, kind) {
    if (window.Ufq && typeof window.Ufq.toast === 'function') {
      window.Ufq.toast(msg, kind);
    }
  }

  function currentUser() {
    return window.Ufq && typeof window.Ufq.user === 'function' ? window.Ufq.user() : null;
  }

  function ensureLoaded() {
    var u = currentUser();
    if (!u || !u.id || !window.Ufq || typeof window.Ufq.rest !== 'function') {
      return Promise.resolve(savedSet);
    }
    if (loadedForUser === u.id) return Promise.resolve(savedSet);
    if (loadingPromise) return loadingPromise;

    loadingPromise = window.Ufq.rest('/rest/v1/saved_questions?select=question_id&user_id=eq.' + encodeURIComponent(u.id))
      .then(function (rows) {
        savedSet = {};
        if (Array.isArray(rows)) {
          rows.forEach(function (r) {
            if (r && r.question_id) savedSet[String(r.question_id)] = true;
          });
        }
        loadedForUser = u.id;
        loadingPromise = null;
        try {
          window.dispatchEvent(new CustomEvent('ufq:saved-loaded', { detail: savedSet }));
        } catch (e) { /* ignore */ }
        return savedSet;
      })
      .catch(function (err) {
        loadingPromise = null;
        if (isMissingTable(err)) loadedForUser = u.id;
        return savedSet;
      });

    return loadingPromise;
  }

  function applyBtnState(btnEl, saved) {
    if (!btnEl || !btnEl.setAttribute) return;
    btnEl.setAttribute('aria-pressed', saved ? 'true' : 'false');
    btnEl.dataset.saved = saved ? '1' : '0';
    var lbl = btnEl.querySelector ? btnEl.querySelector('[data-save-label]') : null;
    if (lbl) {
      lbl.textContent = saved ? 'Saved' : 'Save';
    } else if (btnEl.dataset.ufqIconOnly !== '1') {
      btnEl.textContent = saved ? '★ Saved' : '☆ Save';
    }
    var icon = btnEl.querySelector ? btnEl.querySelector('[data-save-icon]') : null;
    if (icon) {
      icon.setAttribute('fill', saved ? 'currentColor' : 'none');
    }
  }

  function isSaved(questionId) {
    if (!questionId) return false;
    return !!savedSet[String(questionId)];
  }

  function toggleSave(questionId, btnEl) {
    if (!questionId) return Promise.resolve(false);
    var u = currentUser();
    if (!u || !u.id) {
      toast('Please sign in to save questions.');
      return Promise.resolve(false);
    }
    if (!window.Ufq || typeof window.Ufq.rest !== 'function') {
      return Promise.resolve(false);
    }

    var id = String(questionId);
    if (btnEl) btnEl.disabled = true;

    return ensureLoaded().then(function () {
      var wasSaved = !!savedSet[id];
      if (wasSaved) {
        return window.Ufq.rest(
          '/rest/v1/saved_questions?user_id=eq.' + encodeURIComponent(u.id) + '&question_id=eq.' + encodeURIComponent(id),
          { method: 'DELETE', headers: { Prefer: 'return=minimal' } }
        ).then(function () {
          delete savedSet[id];
          applyBtnState(btnEl, false);
          toast('Removed from saved.', 'ok');
          return false;
        });
      }

      return window.Ufq.rest('/rest/v1/saved_questions', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ user_id: u.id, question_id: id })
      }).then(function () {
        savedSet[id] = true;
        applyBtnState(btnEl, true);
        toast('Saved to your bookmarks.', 'ok');
        return true;
      }).catch(function (err) {
        if (err && err.status === 409) {
          savedSet[id] = true;
          applyBtnState(btnEl, true);
          return true;
        }
        throw err;
      });
    }).catch(function (err) {
      if (isMissingTable(err)) {
        toast('Saved questions are not enabled yet.');
      } else {
        toast((err && err.message) || 'Could not update bookmark.');
      }
      return !!savedSet[id];
    }).finally(function () {
      if (btnEl) btnEl.disabled = false;
    });
  }

  function ensureStyles() {
    if (document.getElementById('ufq-qtools-style')) return;
    var s = document.createElement('style');
    s.id = 'ufq-qtools-style';
    s.textContent =
      '.ufq-qt-backdrop{position:fixed;inset:0;z-index:2147482000;background:rgba(0,48,73,.42);display:flex;align-items:center;justify-content:center;padding:16px}' +
      '.ufq-qt-modal{width:min(460px,100%);background:#fff;color:#003049;border:1px solid rgba(0,48,73,.16);border-radius:18px;padding:22px;font:14px/1.45 "Inter Tight",system-ui,sans-serif;display:flex;flex-direction:column;gap:14px}' +
      '.ufq-qt-head{display:flex;align-items:center;justify-content:space-between;gap:12px}' +
      '.ufq-qt-title{margin:0;font:600 20px/1.2 "Newsreader",Georgia,serif;color:#003049}' +
      '.ufq-qt-close{appearance:none;background:transparent;border:1px solid rgba(0,48,73,.16);color:#003049;width:32px;height:32px;border-radius:10px;cursor:pointer;font:600 16px/1 sans-serif;display:grid;place-items:center}' +
      '.ufq-qt-close:hover{background:#EEF2F5}' +
      '.ufq-qt-chips{display:flex;flex-wrap:wrap;gap:8px}' +
      '.ufq-qt-chip{appearance:none;background:#F4F6F8;color:#003049;border:1px solid rgba(0,48,73,.14);border-radius:999px;padding:7px 13px;font:600 13px/1.2 inherit;cursor:pointer;transition:background .15s,color .15s,border-color .15s}' +
      '.ufq-qt-chip[aria-pressed="true"]{background:#003049;color:#fff;border-color:#003049}' +
      '.ufq-qt-note{width:100%;min-height:82px;resize:vertical;padding:10px 12px;border-radius:12px;border:1px solid rgba(0,48,73,.2);font:14px/1.45 inherit;color:#003049;background:#fff;box-sizing:border-box}' +
      '.ufq-qt-note:focus{outline:2px solid #669BBC;outline-offset:1px}' +
      '.ufq-qt-err{margin:0;font-size:13px;color:#C1121F;font-weight:600}' +
      '.ufq-qt-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:2px}' +
      '.ufq-qt-btn{appearance:none;border-radius:999px;padding:9px 18px;font:600 14px/1.2 inherit;cursor:pointer;border:1px solid rgba(0,48,73,.2);background:#fff;color:#003049}' +
      '.ufq-qt-btn:hover{background:#F4F6F8}' +
      '.ufq-qt-btn.primary{background:#C1121F;color:#fff;border-color:#C1121F}' +
      '.ufq-qt-btn.primary:hover{background:#A10E1A}' +
      '.ufq-qt-btn:disabled{opacity:.55;cursor:not-allowed}';
    document.head.appendChild(s);
  }

  function openReportModal(questionId) {
    if (!questionId) {
      toast('This question cannot be reported.');
      return;
    }
    var u = currentUser();
    if (!u || !u.id) {
      toast('Please sign in to report a question.');
      return;
    }
    if (!window.Ufq || typeof window.Ufq.rest !== 'function') return;

    ensureStyles();
    var existing = document.getElementById('ufq-qt-report-backdrop');
    if (existing) existing.remove();

    var selected = REASONS[0];

    var backdrop = document.createElement('div');
    backdrop.id = 'ufq-qt-report-backdrop';
    backdrop.className = 'ufq-qt-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'Report question');

    var modal = document.createElement('div');
    modal.className = 'ufq-qt-modal';

    var head = document.createElement('div');
    head.className = 'ufq-qt-head';
    var title = document.createElement('h2');
    title.className = 'ufq-qt-title';
    title.textContent = 'Report an issue';
    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ufq-qt-close';
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.textContent = '×';
    head.appendChild(title);
    head.appendChild(closeBtn);

    var sub = document.createElement('p');
    sub.style.cssText = 'margin:0;color:rgba(0,48,73,.72);font-size:13px';
    sub.textContent = 'What looks wrong with this question?';

    var chips = document.createElement('div');
    chips.className = 'ufq-qt-chips';
    chips.setAttribute('role', 'group');
    chips.setAttribute('aria-label', 'Reason');

    var chipEls = REASONS.map(function (reason) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ufq-qt-chip';
      b.textContent = reason;
      b.setAttribute('aria-pressed', reason === selected ? 'true' : 'false');
      b.onclick = function () {
        selected = reason;
        chipEls.forEach(function (c) {
          c.setAttribute('aria-pressed', c.textContent === selected ? 'true' : 'false');
        });
      };
      chips.appendChild(b);
      return b;
    });

    var note = document.createElement('textarea');
    note.className = 'ufq-qt-note';
    note.maxLength = 1000;
    note.placeholder = 'Optional note (e.g. which step or option is wrong)';
    note.setAttribute('aria-label', 'Optional note');

    var errEl = document.createElement('p');
    errEl.className = 'ufq-qt-err';
    errEl.hidden = true;

    var actions = document.createElement('div');
    actions.className = 'ufq-qt-actions';
    var cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'ufq-qt-btn';
    cancelBtn.textContent = 'Cancel';
    var submitBtn = document.createElement('button');
    submitBtn.type = 'button';
    submitBtn.className = 'ufq-qt-btn primary';
    submitBtn.textContent = 'Submit report';
    actions.appendChild(cancelBtn);
    actions.appendChild(submitBtn);

    modal.appendChild(head);
    modal.appendChild(sub);
    modal.appendChild(chips);
    modal.appendChild(note);
    modal.appendChild(errEl);
    modal.appendChild(actions);
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);

    function close() {
      document.removeEventListener('keydown', onKey);
      backdrop.remove();
    }
    function onKey(e) {
      if (e.key === 'Escape') close();
    }
    document.addEventListener('keydown', onKey);
    closeBtn.onclick = close;
    cancelBtn.onclick = close;
    backdrop.onclick = function (e) {
      if (e.target === backdrop) close();
    };

    submitBtn.onclick = function () {
      errEl.hidden = true;
      submitBtn.disabled = true;
      submitBtn.textContent = 'Sending…';
      window.Ufq.rest('/rest/v1/question_reports', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          question_id: String(questionId),
          user_id: u.id,
          reason: selected,
          note: String(note.value || '').trim()
        })
      }).then(function () {
        close();
        toast("Thanks — we'll check it", 'ok');
      }).catch(function (err) {
        var msg = String((err && err.message) || err || '');
        if ((err && err.status === 409) || /duplicate|unique|already/i.test(msg)) {
          close();
          toast('You already reported this question.');
          return;
        }
        if (isMissingTable(err)) {
          close();
          toast('Question reporting is not enabled yet.');
          return;
        }
        submitBtn.disabled = false;
        submitBtn.textContent = 'Submit report';
        errEl.textContent = msg || 'Could not submit report.';
        errEl.hidden = false;
      });
    };
  }

  window.UfqQTools = {
    openReportModal: openReportModal,
    isSaved: isSaved,
    toggleSave: toggleSave,
    ensureLoaded: ensureLoaded
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { ensureLoaded(); });
  } else {
    ensureLoaded();
  }
})();
