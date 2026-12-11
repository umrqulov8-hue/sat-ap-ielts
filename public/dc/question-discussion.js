(function () {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderMathText(raw) {
    var text = String(raw == null ? '' : raw);
    var parts = [];
    var re = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g;
    var last = 0;
    var m;
    while ((m = re.exec(text)) !== null) {
      if (m.index > last) parts.push({ t: 'txt', v: text.slice(last, m.index) });
      var tok = m[0];
      var disp = tok.indexOf('$$') === 0;
      var expr = disp ? tok.slice(2, -2) : tok.slice(1, -1);
      parts.push({ t: 'math', v: expr, disp: disp });
      last = re.lastIndex;
    }
    if (last < text.length) parts.push({ t: 'txt', v: text.slice(last) });

    return parts.map(function (p) {
      if (p.t === 'math') {
        if (window.katex && typeof window.katex.renderToString === 'function') {
          try {
            return window.katex.renderToString(p.v, { displayMode: p.disp, throwOnError: false });
          } catch (e) {}
        }
        return '<code>' + esc(window.Ufq && window.Ufq.tex ? window.Ufq.tex(p.v) : p.v) + '</code>';
      }
      var s = esc(p.v);
      s = s.replace(/\*\*([^*\n]+?)\*\*/g, '<b>$1</b>');
      s = s.replace(/`([^`\n]+?)`/g, '<code style="background:rgba(0,48,73,.07);padding:1px 5px;border-radius:5px">$1</code>');
      return s.replace(/\n/g, '<br>');
    }).join('');
  }

  function mount(container, questionId, answered) {
    if (!container) return;
    if (!answered || !questionId) {
      container.innerHTML = '';
      container.style.display = 'none';
      return;
    }
    container.style.display = 'block';

    var U = window.Ufq;
    if (!U || !U.rest) return;
    var u = U.user && U.user();
    var myVotes = {};
    var comments = [];

    function load() {
      var reqs = [
        U.rest('/rest/v1/question_comments?select=id,user_id,author_name,body,upvotes,created_at&question_id=eq.' + encodeURIComponent(questionId) + '&hidden=eq.false&order=upvotes.desc,created_at.desc&limit=50').catch(function () { return []; })
      ];
      if (u && u.id) {
        reqs.push(U.rest('/rest/v1/question_comment_votes?select=comment_id&user_id=eq.' + encodeURIComponent(u.id)).catch(function () { return []; }));
      }
      Promise.all(reqs).then(function (res) {
        comments = res[0] || [];
        myVotes = {};
        (res[1] || []).forEach(function (v) { myVotes[v.comment_id] = true; });
        render();
      });
    }

    function render() {
      var html = '<div style="margin-top:16px;padding:18px;border-radius:18px;background:#F4F6F8;display:flex;flex-direction:column;gap:12px">' +
        '<div style="display:flex;justify-content:space-between;align-items:center">' +
        '<span style="font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:.08em;color:#669BBC">Discussion (' + comments.length + ')</span>' +
        '</div>';

      if (u && u.id) {
        html += '<div style="display:flex;gap:8px;align-items:flex-start;flex-wrap:wrap">' +
          '<textarea id="ufq-disc-inp" maxlength="1000" rows="2" placeholder="Share a tip or explanation (supports $LaTeX$ and **bold**, max 1000 chars)…" style="flex:1;min-width:220px;padding:10px 12px;border-radius:12px;border:1px solid rgba(0,48,73,.2);font:14px Inter Tight,sans-serif;resize:vertical"></textarea>' +
          '<button type="button" id="ufq-disc-post" style="min-height:40px;padding:0 18px;border-radius:999px;border:0;background:#003049;color:#fff;font:600 13.5px Inter Tight,sans-serif;cursor:pointer">Post</button>' +
          '</div>';
      }

      if (!comments.length) {
        html += '<div style="font-size:13.5px;color:rgba(0,48,73,.65)">No comments yet. Be the first to share an insight!</div>';
      } else {
        html += '<div style="display:flex;flex-direction:column;gap:8px">';
        comments.forEach(function (c) {
          var voted = !!myVotes[c.id];
          var when = c.created_at ? new Date(c.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
          var count = (c.upvotes || 0) + (voted ? 1 : 0);
          html += '<div style="padding:12px 14px;border-radius:14px;background:#FFFFFF;box-shadow:inset 0 0 0 1px rgba(0,48,73,.1);display:flex;flex-direction:column;gap:6px">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12.5px;color:rgba(0,48,73,.65)">' +
            '<b style="color:#003049">' + esc(c.author_name || 'Student') + '</b>' +
            '<span>' + esc(when) + '</span>' +
            '</div>' +
            '<div style="font-size:14px;line-height:1.5;color:#003049;overflow-wrap:anywhere">' + renderMathText(c.body) + '</div>' +
            '<div style="display:flex;gap:8px;align-items:center;margin-top:2px">' +
            '<button type="button" data-vote="' + esc(c.id) + '" style="border:0;border-radius:999px;padding:4px 10px;font:600 12px Inter Tight,sans-serif;cursor:pointer;background:' + (voted ? '#003049' : '#F4F6F8') + ';color:' + (voted ? '#fff' : '#003049') + '">▲ ' + count + '</button>' +
            '<button type="button" data-flag="' + esc(c.id) + '" style="border:0;background:transparent;color:rgba(0,48,73,.55);font:600 12px Inter Tight,sans-serif;cursor:pointer">Report</button>' +
            '</div></div>';
        });
        html += '</div>';
      }
      html += '</div>';
      container.innerHTML = html;

      var postBtn = container.querySelector('#ufq-disc-post');
      var inp = container.querySelector('#ufq-disc-inp');
      if (postBtn && inp) {
        postBtn.addEventListener('click', function () {
          var body = (inp.value || '').trim();
          if (!body) { U.toast('Write a comment first.', 'err'); return; }
          if (body.length > 1000) { U.toast('Keep comments under 1000 characters.', 'err'); return; }
          postBtn.disabled = true;
          U.rest('/rest/v1/question_comments', {
            method: 'POST',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify({
              question_id: questionId,
              user_id: u.id,
              author_name: (U.displayName && U.displayName()) || 'Student',
              body: body
            })
          }).then(function () {
            inp.value = '';
            U.toast('Comment posted.', 'ok');
            load();
          }).catch(function (err) {
            U.toast((err && err.message) || 'Could not post comment.');
          }).finally(function () { postBtn.disabled = false; });
        });
      }

      container.querySelectorAll('[data-vote]').forEach(function (b) {
        b.addEventListener('click', function () {
          if (!u || !u.id) { U.toast('Sign in to upvote.'); return; }
          var cid = Number(b.getAttribute('data-vote'));
          var isVoted = !!myVotes[cid];
          var req = isVoted
            ? U.rest('/rest/v1/question_comment_votes?comment_id=eq.' + cid + '&user_id=eq.' + encodeURIComponent(u.id), { method: 'DELETE', headers: { Prefer: 'return=minimal' } })
            : U.rest('/rest/v1/question_comment_votes', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ comment_id: cid, user_id: u.id }) });
          req.then(function () {
            if (isVoted) delete myVotes[cid];
            else myVotes[cid] = true;
            render();
          }).catch(function () { U.toast('Could not update vote.'); });
        });
      });

      container.querySelectorAll('[data-flag]').forEach(function (b) {
        b.addEventListener('click', function () {
          if (!u || !u.id) { U.toast('Sign in to report.'); return; }
          var cid = b.getAttribute('data-flag');
          U.rest('/rest/v1/feedback', {
            method: 'POST',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({
              user_id: u.id,
              page: location.pathname,
              kind: 'content',
              body: 'Flagged discussion comment #' + cid + ' on question ' + questionId
            })
          }).then(function () {
            U.toast('Comment reported for review.', 'ok');
          }).catch(function () {
            U.toast('Could not submit report.');
          });
        });
      });
    }

    load();
  }

  window.UfqDiscussion = { mount: mount };
})();
