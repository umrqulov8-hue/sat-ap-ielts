(function () {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function mountJoin(el) {
    if (!el || !window.Ufq) return;
    var u = window.Ufq.user && window.Ufq.user();
    if (!u || !u.id) return;

    function render(classes) {
      var html = '<div style="display:flex;flex-direction:column;gap:12px">' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">' +
        '<input type="text" id="ufq-class-code-inp" maxlength="8" placeholder="6-char class code" style="min-height:40px;padding:0 12px;border-radius:12px;border:1px solid rgba(0,48,73,.22);font:600 14px Inter Tight,sans-serif;text-transform:uppercase;width:180px">' +
        '<button type="button" id="ufq-class-join-btn" class="btn navy" style="min-height:40px;padding:0 18px;border-radius:999px;background:#003049;color:#fff;border:0;font:600 14px Inter Tight,sans-serif;cursor:pointer">Join class</button>' +
        '</div>';
      if (classes && classes.length) {
        html += '<div style="display:flex;flex-direction:column;gap:8px">';
        classes.forEach(function (c) {
          html += '<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 14px;border-radius:12px;background:#F4F6F8">' +
            '<div><b>' + esc(c.name) + '</b> <span style="font-size:12px;color:rgba(0,48,73,.6)">(' + esc(c.code) + ')</span></div>' +
            '<button type="button" data-leave="' + esc(c.id) + '" style="background:transparent;border:1px solid rgba(193,18,31,.35);color:#C1121F;border-radius:999px;padding:4px 12px;font:600 12px Inter Tight,sans-serif;cursor:pointer">Leave</button>' +
            '</div>';
        });
        html += '</div>';
      } else {
        html += '<div style="font-size:13.5px;color:rgba(0,48,73,.65)">You have not joined any classes yet.</div>';
      }
      html += '</div>';
      el.innerHTML = html;

      var btn = el.querySelector('#ufq-class-join-btn');
      var inp = el.querySelector('#ufq-class-code-inp');
      if (btn && inp) {
        btn.addEventListener('click', function () {
          var code = (inp.value || '').trim().toUpperCase();
          if (!code) { window.Ufq.toast('Enter a 6-character class code.', 'err'); return; }
          btn.disabled = true;
          window.Ufq.rest('/rest/v1/rpc/join_class_by_code', {
            method: 'POST',
            body: JSON.stringify({ p_code: code })
          }).then(function (res) {
            window.Ufq.toast('Joined ' + ((res && res.name) || code), 'ok');
            load();
          }).catch(function (err) {
            window.Ufq.toast((err && err.message) || 'Class code not found.');
          }).finally(function () { btn.disabled = false; });
        });
      }
      el.querySelectorAll('[data-leave]').forEach(function (b) {
        b.addEventListener('click', function () {
          var cid = b.getAttribute('data-leave');
          window.Ufq.rest('/rest/v1/class_members?class_id=eq.' + encodeURIComponent(cid) + '&user_id=eq.' + encodeURIComponent(u.id), {
            method: 'DELETE',
            headers: { Prefer: 'return=minimal' }
          }).then(function () {
            window.Ufq.toast('Left class.', 'ok');
            load();
          }).catch(function () { window.Ufq.toast('Could not leave class.'); });
        });
      });
    }

    function load() {
      window.Ufq.rest('/rest/v1/class_members?select=class_id,classes(id,name,code)&user_id=eq.' + encodeURIComponent(u.id))
        .then(function (rows) {
          var list = (rows || []).map(function (r) { return r.classes; }).filter(Boolean);
          render(list);
        }).catch(function () { render([]); });
    }
    load();
  }

  function mountHomework(el) {
    if (!el || !window.Ufq) return;
    var u = window.Ufq.user && window.Ufq.user();
    if (!u || !u.id) return;

    function load() {
      Promise.all([
        window.Ufq.rest('/rest/v1/assignments?select=id,kind,title,spec,due_at&order=due_at.asc.nullslast').catch(function () { return []; }),
        window.Ufq.rest('/rest/v1/assignment_status?select=assignment_id,completed_at&user_id=eq.' + encodeURIComponent(u.id)).catch(function () { return []; }),
        window.Ufq.rest('/rest/v1/teacher_notes?select=target_kind,target_id,note,created_at&student_id=eq.' + encodeURIComponent(u.id) + '&order=created_at.desc&limit=10').catch(function () { return []; })
      ]).then(function (res) {
        var list = res[0] || [];
        var doneSet = {};
        (res[1] || []).forEach(function (st) { doneSet[st.assignment_id] = true; });
        var notes = res[2] || [];

        if (!list.length && !notes.length) {
          el.innerHTML = '<div style="font-size:14px;color:rgba(0,48,73,.65)">No homework assigned yet.</div>';
          return;
        }
        var html = '<div style="display:flex;flex-direction:column;gap:10px">';
        list.forEach(function (a) {
          var isDone = !!doneSet[a.id];
          var due = a.due_at ? 'Due ' + new Date(a.due_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'No due date';
          html += '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 14px;border-radius:12px;background:#F4F6F8">' +
            '<div><span style="font-size:11px;font-weight:600;text-transform:uppercase;color:#669BBC">' + esc(a.kind) + '</span> ' +
            '<b style="font-size:14.5px">' + esc(a.title) + '</b>' +
            '<div style="font-size:12.5px;color:rgba(0,48,73,.65)">' + esc(due) + (a.spec && a.spec.note ? ' · ' + esc(a.spec.note) : '') + '</div></div>' +
            (isDone
              ? '<span style="font-size:12px;font-weight:600;color:#0F766E">Done</span>'
              : '<button type="button" data-done="' + esc(a.id) + '" style="background:#003049;color:#fff;border:0;border-radius:999px;padding:6px 14px;font:600 12.5px Inter Tight,sans-serif;cursor:pointer">Check &amp; mark done</button>') +
            '</div>';
        });
        if (notes.length) {
          html += '<div style="margin-top:4px;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:.06em;color:#669BBC">Teacher notes</div>';
          notes.forEach(function (n) {
            html += '<div style="padding:10px 12px;border-radius:10px;background:rgba(102,155,188,.12);font-size:13.5px;color:#003049">' +
              '<b>' + esc(n.target_kind) + ':</b> ' + esc(n.note) + '</div>';
          });
        }
        html += '</div>';
        el.innerHTML = html;

        el.querySelectorAll('[data-done]').forEach(function (b) {
          b.addEventListener('click', function () {
            var aid = b.getAttribute('data-done');
            b.disabled = true;
            window.Ufq.rest('/rest/v1/rpc/complete_assignment', {
              method: 'POST',
              body: JSON.stringify({ p_id: aid })
            }).then(function () {
              window.Ufq.toast('Homework marked complete!', 'ok');
              load();
            }).catch(function (err) {
              b.disabled = false;
              var msg = String((err && err.message) || '');
              if (/PGRST202|404|Could not find/i.test(msg)) {
                /* the new SQL has not been run yet: keep the old behaviour until it is */
                window.Ufq.rest('/rest/v1/assignment_status?on_conflict=assignment_id,user_id', {
                  method: 'POST',
                  headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
                  body: JSON.stringify({ assignment_id: aid, user_id: u.id })
                }).then(function () { window.Ufq.toast('Homework marked complete!', 'ok'); load(); })
                  .catch(function () { window.Ufq.toast('Could not update homework.'); });
                return;
              }
              window.Ufq.toast(msg.replace(/^.*?:\s*/, '') || 'We did not find finished work for this homework yet.');
            });
          });
        });
      });
    }
    load();
  }

  window.UfqClassesWidget = { mountJoin: mountJoin, mountHomework: mountHomework };

  function boot() {
    var joinEl = document.getElementById('ufq-join-class');
    if (joinEl) mountJoin(joinEl);
    var hwEl = document.getElementById('ufq-homework-card');
    if (hwEl) mountHomework(hwEl);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
