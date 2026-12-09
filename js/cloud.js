/* cloud.js —— 账号登录 + 云端备份（Supabase）

   为什么不用别人的 SDK：整个功能只需要六个请求（注册、登录、刷新、退出、
   上传、下载），手写出来每一行都能对着屏幕讲清楚；也不用担心哪个 CDN
   在别人网里打不开。请求地址和 key 都在 js/cloud-config.js 里。

   为什么 key 写在网页里是安全的：
   这是 Supabase 的「匿名公开 key」，它本身不授予任何数据权限。真正的权限
   写在数据库的行级安全策略（RLS）里：表里每行都带 user_id，策略规定
   「只能读写 user_id = 当前登录用户的行」。所以别人拿到这个 key，
   也读不到你的记录。绝不能放进来的是 service_role key。

   备份什么：本机这几个 localStorage 键，打包成一列 JSON 存一行。
   恢复时以云端那份为准（会先问一句），所以「备份 → 换设备 → 恢复」是好使的。
   不做自动合并：两边都改过的时候，谁新谁旧说不清，与其猜，不如让人确认。
*/
(function () {
  'use strict';

  var CFG = window.JRYI_CLOUD_CONFIG || {};
  var URL = (CFG.url || '').replace(/\/+$/, '');
  var KEY = CFG.anonKey || '';
  var TABLE = CFG.table || 'jinriyi_backup';

  var SESSION_KEY = 'jryi.cloud.session';   // 登录状态（含刷新用的 refresh_token）
  var LAST_KEY = 'jryi.cloud.last';         // 上次同步的时间与方向

  // 打包进云端的键：记录、建议反馈、档案、设置、知识卡投票、用过的位置、主题
  var BACKUP_KEYS = [
    'jryi.checkins', 'jryi.feedback', 'jryi.profile', 'jryi.settings',
    'jryi.vote', 'jryi.places', 'jryi.theme'
  ];

  function configured() { return !!(URL && KEY); }

  /* ---------- 本地登录状态 ---------- */

  function readSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch (e) { return null; }
  }

  function writeSession(s) {
    try {
      if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
      else localStorage.removeItem(SESSION_KEY);
    } catch (e) { /* 存不进去就当作没登录，不影响别的功能 */ }
  }

  function lastSync() {
    try { return JSON.parse(localStorage.getItem(LAST_KEY) || 'null'); } catch (e) { return null; }
  }

  function setLastSync(dir) {
    try {
      localStorage.setItem(LAST_KEY, JSON.stringify({ at: new Date().toISOString(), dir: dir }));
    } catch (e) {}
  }

  /* ---------- 一个最小的请求封装 ---------- */

  function request(path, opts) {
    opts = opts || {};
    var headers = { apikey: KEY, 'Content-Type': 'application/json' };
    if (opts.token) headers.Authorization = 'Bearer ' + opts.token;
    if (opts.headers) {
      for (var k in opts.headers) { if (opts.headers.hasOwnProperty(k)) headers[k] = opts.headers[k]; }
    }

    return fetch(URL + path, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
        if (!res.ok) {
          // Supabase 的报错字段不统一，这几个都见过，优先挑能给用户看的那一个
          var msg = (data && (data.msg || data.error_description || data.message ||
            (data.error && data.error.message) || data.error)) || ('HTTP ' + res.status);
          var err = new Error(String(msg));
          err.status = res.status;
          err.data = data;
          throw err;
        }
        return data;
      });
    });
  }

  /* ---------- 账号 ---------- */

  function saveAuth(d) {
    if (!d || !d.access_token) return null;
    var session = {
      access: d.access_token,
      refresh: d.refresh_token,
      // 提前一分钟当过期，免得请求正好卡在边界上
      expires: Date.now() + ((d.expires_in || 3600) - 60) * 1000,
      user: d.user || (readSession() || {}).user || null
    };
    writeSession(session);
    return session;
  }

  function signUp(email, password) {
    return request('/auth/v1/signup', {
      method: 'POST',
      body: { email: email, password: password }
    }).then(function (d) {
      // 项目里关了「邮箱验证」时，注册当场就返回 token；开着的话要等点邮件里的链接
      if (d && d.access_token) return { session: saveAuth(d) };
      return { pending: true };
    });
  }

  function signIn(email, password) {
    return request('/auth/v1/token?grant_type=password', {
      method: 'POST',
      body: { email: email, password: password }
    }).then(function (d) {
      if (!d || !d.access_token) throw new Error('登录没有返回凭证');
      return { session: saveAuth(d) };
    });
  }

  function refresh() {
    var s = readSession();
    if (!s || !s.refresh) return Promise.reject(new Error('登录状态已失效，请重新登录'));
    return request('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      body: { refresh_token: s.refresh }
    }).then(function (d) {
      if (!d || !d.access_token) throw new Error('刷新登录状态失败');
      return saveAuth(d);
    });
  }

  // 拿一个还能用的 access token：没过期就直接用，过期了先刷新
  function token() {
    var s = readSession();
    if (!s) return Promise.reject(new Error('还没登录'));
    if (s.expires && s.expires > Date.now()) return Promise.resolve(s.access);
    return refresh().then(function (n) { return n.access; });
  }

  function me() {
    return token().then(function (t) {
      return request('/auth/v1/user', { token: t });
    }).then(function (u) {
      var s = readSession() || {};
      s.user = u;
      writeSession(s);
      return u;
    });
  }

  function signOut() {
    var s = readSession();
    writeSession(null);
    if (!s || !s.access) return Promise.resolve();
    // 退出失败也无所谓，本地状态已经清掉了
    return request('/auth/v1/logout', { method: 'POST', token: s.access }).catch(function () {});
  }

  /* ---------- 备份 / 恢复 ---------- */

  function collect() {
    var data = { version: 1, exportedAt: new Date().toISOString(), keys: {} };
    for (var i = 0; i < BACKUP_KEYS.length; i++) {
      var k = BACKUP_KEYS[i];
      var raw = null;
      try { raw = localStorage.getItem(k); } catch (e) { raw = null; }
      if (raw !== null) {
        try { data.keys[k] = JSON.parse(raw); } catch (e) { data.keys[k] = raw; }
      }
    }
    return data;
  }

  function apply(data) {
    if (!data || !data.keys) throw new Error('云端那份数据格式不对');
    for (var k in data.keys) {
      if (!data.keys.hasOwnProperty(k)) continue;
      if (BACKUP_KEYS.indexOf(k) < 0) continue;   // 只认白名单里的键，别的不要
      try {
        localStorage.setItem(k, JSON.stringify(data.keys[k]));
      } catch (e) { /* 单个键写不进去就跳过 */ }
    }
  }

  function push() {
    return me().then(function (u) {
      return token().then(function (t) {
        return request('/rest/v1/' + TABLE + '?on_conflict=user_id', {
          method: 'POST',
          token: t,
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: { user_id: u.id, payload: collect(), updated_at: new Date().toISOString() }
        });
      }).then(function () {
        setLastSync('push');
        return true;
      });
    });
  }

  function pull() {
    return me().then(function (u) {
      return token().then(function (t) {
        return request('/rest/v1/' + TABLE +
          '?select=payload,updated_at&user_id=eq.' + u.id, { token: t });
      });
    }).then(function (rows) {
      var row = (rows && rows[0]) || null;
      return row ? { payload: row.payload, updatedAt: row.updated_at } : null;
    });
  }

  /* ---------- 设置页那块界面 ---------- */

  function $(id) { return document.getElementById(id); }

  function fmtTime(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 ' +
      pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function paint() {
    var host = $('account');
    if (!host) return;

    var stateEl = $('account-state');
    var formEl = $('account-form');
    var signedEl = $('account-signedin');
    var tipEl = $('account-tip');
    var session = readSession();

    if (!configured()) {
      if (stateEl) stateEl.textContent = '云同步还没配置。本机照常记录，填好 js/cloud-config.js 里的两个值就能登录。';
      if (formEl) formEl.hidden = true;
      if (signedEl) signedEl.hidden = true;
      return;
    }

    var user = session && session.user;
    if (user && user.email) {
      var last = lastSync();
      if (stateEl) {
        stateEl.textContent = '已登录：' + user.email +
          (last ? '（上次' + (last.dir === 'push' ? '备份' : '恢复') + '于 ' + fmtTime(last.at) + '）' : '');
      }
      if (formEl) formEl.hidden = true;
      if (signedEl) signedEl.hidden = false;
    } else {
      if (stateEl) stateEl.textContent = '还没登录。登录后可以把这几天的记录、档案和设置备份到云端，换台设备能接着用。';
      if (formEl) formEl.hidden = false;
      if (signedEl) signedEl.hidden = true;
    }
    if (tipEl) tipEl.textContent = '';
  }

  function tip(text, bad) {
    var el = $('account-tip');
    if (!el) return;
    el.textContent = text || '';
    el.setAttribute('data-bad', bad ? '1' : '0');
  }

  function wire() {
    var host = $('account');
    if (!host) return;

    var formEl = $('account-form');
    var emailEl = $('account-email');
    var pwdEl = $('account-password');

    function busy(on, text) {
      var btns = host.querySelectorAll('button');
      for (var i = 0; i < btns.length; i++) btns[i].disabled = !!on;
      if (on && text) tip(text);
    }

    if (formEl) {
      formEl.addEventListener('submit', function (e) {
        e.preventDefault();
        var email = (emailEl && emailEl.value || '').trim();
        var pwd = (pwdEl && pwdEl.value) || '';
        if (!email || !pwd) { tip('邮箱和密码都要填', true); return; }
        busy(true, '正在登录…');
        signIn(email, pwd).then(function () {
          paint();
          tip('登录成功。点「备份到云端」把本机的记录传上去。');
        }).catch(function (err) {
          tip('登录失败：' + err.message, true);
        }).then(function () { busy(false); });
      });
    }

    var signupBtn = $('account-signup');
    if (signupBtn) {
      signupBtn.addEventListener('click', function () {
        var email = (emailEl && emailEl.value || '').trim();
        var pwd = (pwdEl && pwdEl.value) || '';
        if (!email || !pwd) { tip('先把邮箱和密码填上，再点注册', true); return; }
        if (pwd.length < 6) { tip('密码至少 6 位', true); return; }
        busy(true, '正在注册…');
        signUp(email, pwd).then(function (r) {
          if (r && r.pending) {
            tip('注册好了。去邮箱点确认链接，再回来登录。');
          } else {
            paint();
            tip('注册并登录成功。点「备份到云端」把本机的记录传上去。');
          }
        }).catch(function (err) {
          tip('注册失败：' + err.message, true);
        }).then(function () { busy(false); });
      });
    }

    var pushBtn = $('account-push');
    if (pushBtn) {
      pushBtn.addEventListener('click', function () {
        busy(true, '正在备份…');
        push().then(function () {
          paint();
          tip('已备份到云端。');
        }).catch(function (err) {
          tip('备份失败：' + err.message, true);
        }).then(function () { busy(false); });
      });
    }

    var pullBtn = $('account-pull');
    if (pullBtn) {
      pullBtn.addEventListener('click', function () {
        busy(true, '正在读取云端…');
        pull().then(function (row) {
          if (!row) { tip('云端还没有备份。先在这台设备点「备份到云端」。'); return; }
          var when = fmtTime(row.updatedAt);
          var ok = window.confirm(
            '云端那份是 ' + when + ' 备份的。\n\n' +
            '恢复会覆盖这台设备现在的记录、档案和设置，确定吗？'
          );
          if (!ok) { tip('没有恢复，本机数据没动。'); return; }
          apply(row.payload);
          setLastSync('pull');
          location.reload();
        }).catch(function (err) {
          tip('读取失败：' + err.message, true);
        }).then(function () { busy(false); });
      });
    }

    var outBtn = $('account-signout');
    if (outBtn) {
      outBtn.addEventListener('click', function () {
        signOut().then(function () {
          paint();
          tip('已退出。本机数据都还在。');
        });
      });
    }
  }

  window.JRYI_CLOUD = {
    configured: configured,
    session: readSession,
    signUp: signUp,
    signIn: signIn,
    signOut: signOut,
    me: me,
    push: push,
    pull: pull,
    paint: paint
  };

  function boot() { wire(); paint(); }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
