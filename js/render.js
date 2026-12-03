/* render.js —— 按页面分工的小逻辑。
   数据只有一处来源：localStorage 里的 jryi.checkins（打卡记录）和 jryi.feedback（照做了/没照做）。 */
(function () {
  'use strict';

  var KEY = 'jryi.checkins';
  var FEEDBACK_KEY = 'jryi.feedback';
  var MOOD = { 1: '很糟', 2: '不太好', 3: '一般', 4: '还不错', 5: '很好' };
  var page = document.body.dataset.page;   // 靠 body 上的 data-page 判断现在在哪一页

  /* ---------- 几个小工具 ---------- */

  function readJSON(key) {
    try {
      return JSON.parse(localStorage.getItem(key)) || {};
    } catch (e) {
      return {};   // 存的东西坏了就当空的，页面不能因此白屏
    }
  }

  function writeJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      // 浏览器禁用了本地存储时，至少别让页面崩掉
      console.warn('存不进去：', e);
    }
  }

  function todayKey() {
    var d = new Date();
    var m = ('0' + (d.getMonth() + 1)).slice(-2);
    var day = ('0' + d.getDate()).slice(-2);
    return d.getFullYear() + '-' + m + '-' + day;
  }

  function make(tag, text, className) {
    var e = document.createElement(tag);
    if (text !== undefined) e.textContent = text;
    if (className) e.className = className;
    return e;
  }

  /* ---------- 首页：三条建议的「照做了 / 没照做」 ---------- */

  if (page === 'index') {
    var articles = document.querySelectorAll('main article');

    for (var i = 0; i < articles.length; i++) {
      (function (article, key) {
        var buttons = article.querySelectorAll('button');
        if (buttons.length < 2) return;

        var today = readJSON(FEEDBACK_KEY)[todayKey()] || {};

        function paint() {
          for (var b = 0; b < buttons.length; b++) {
            var on = buttons[b].getAttribute('data-value') === today[key];
            buttons[b].setAttribute('aria-pressed', on ? 'true' : 'false');
          }
        }

        function save(value) {
          var all = readJSON(FEEDBACK_KEY);
          var day = all[todayKey()] || {};
          day[key] = day[key] === value ? '' : value;   // 再点一次就取消
          all[todayKey()] = day;
          writeJSON(FEEDBACK_KEY, all);
          today = day;   // 只更新本页这一条的记录对象
          paint();
        }

        for (var b = 0; b < buttons.length; b++) {
          buttons[b].addEventListener('click', function () {
            save(this.getAttribute('data-value'));
          });
        }

        paint();
      })(articles[i], ['wear', 'eat', 'do'][i]);
    }
  }

  /* ---------- 打卡：提交后写进 localStorage，再去记录页 ---------- */

  if (page === 'checkin') {
    var form = document.querySelector('form');

    if (form) {
      form.addEventListener('submit', function (event) {
        event.preventDefault();   // 先拦住默认的「刷新并清空」

        var mood = form.querySelector('input[name="mood"]:checked');
        var tip = form.querySelector('.tip');
        if (!tip) {
          tip = make('p', '', 'tip');
          form.appendChild(tip);
        }

        if (!mood) {
          tip.textContent = '先选一个心情，其它都可以空着。';
          return;
        }

        var body = [];
        var boxes = form.querySelectorAll('input[name="body"]:checked');
        for (var i = 0; i < boxes.length; i++) body.push(boxes[i].value);

        var note = form.querySelector('textarea[name="note"]');
        var all = readJSON(KEY);
        all[todayKey()] = {
          mood: Number(mood.value),
          body: body,
          note: note ? note.value.trim() : ''
        };
        writeJSON(KEY, all);

        tip.textContent = '记下了，正在带你去我的记录…';
        setTimeout(function () { location.href = 'record.html'; }, 700);
      });
    }
  }

  /* ---------- 我的记录：把数据渲染成日历 ---------- */

  if (page === 'record') {
    var stored = readJSON(KEY);
    var data = Object.keys(stored).length ? stored : (window.JRYI_MOCK ? window.JRYI_MOCK.checkins : {});

    var title = document.getElementById('calendar-title');
    var tbody = document.querySelector('table tbody');
    var now = new Date();
    var year = now.getFullYear();
    var month = now.getMonth();   // 0 = 一月

    if (title) title.textContent = year + ' 年 ' + (month + 1) + ' 月';

    if (tbody) {
      tbody.innerHTML = '';

      var firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;  // 周一当第一列
      var daysInMonth = new Date(year, month + 1, 0).getDate();
      var cells = firstWeekday + daysInMonth;
      var day = 1;

      for (var row = 0; row < Math.ceil(cells / 7); row++) {
        var tr = make('tr');
        for (var col = 0; col < 7; col++) {
          var index = row * 7 + col;
          if (index < firstWeekday || day > daysInMonth) {
            tr.appendChild(make('td'));       // 这个月之外的空格
            continue;
          }

          var key = year + '-' + ('0' + (month + 1)).slice(-2) + '-' + ('0' + day).slice(-2);
          var record = data[key];
          var td = make('td');

          if (record) {
            var a = make('a', String(day));
            a.href = '#' + key;               // 详情还没做，先跳到锚点
            a.appendChild(make('i', MOOD[record.mood] || ''));
            td.appendChild(a);
            td.setAttribute('data-mood', String(record.mood));
          } else {
            td.textContent = String(day);
          }

          tr.appendChild(td);
          day++;
        }
        tbody.appendChild(tr);
      }
    }

    // 发现列表：有数据就从 mock 渲染，没有就保留页面上写死的两条
    var findings = window.JRYI_MOCK && window.JRYI_MOCK.findings;
    var host = document.querySelector('section[aria-labelledby="findings-title"]');
    if (findings && host) {
      var h2 = host.querySelector('h2');
      host.innerHTML = '';
      if (h2) host.appendChild(h2);
      for (var f = 0; f < findings.length; f++) {
        var article = make('article');
        article.appendChild(make('h3', findings[f].title));
        article.appendChild(make('p', findings[f].detail));
        var link = make('p');
        var a2 = make('a', '看依据 →');
        a2.href = findings[f].link;
        link.appendChild(a2);
        article.appendChild(link);
        host.appendChild(article);
      }
    }
  }
})();
