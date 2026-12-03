/* render.js —— 按页面分工的小逻辑。
   数据分两处：
   1. data/ 文件夹里的模拟数据（天气、三条建议）——页面内容从那里读，改数据不用改页面；
   2. localStorage 里用户自己产生的数据（打卡、反馈、档案、设置）——存本机，刷新不丢。 */
(function () {
  'use strict';

  var KEY = 'jryi.checkins';
  var FEEDBACK_KEY = 'jryi.feedback';
  var PROFILE_KEY = 'jryi.profile';
  var SETTINGS_KEY = 'jryi.settings';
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

  // 一组同名 radio 里，被选中的那个的值
  function checkedValue(root, name) {
    var el = root.querySelector('input[name="' + name + '"]:checked');
    return el ? el.value : '';
  }

  // 表单末尾那句提示；没有就现做一个
  function getTip(form) {
    var tip = form.querySelector('.tip');
    if (!tip) {
      tip = make('p', '', 'tip');
      form.appendChild(tip);
    }
    return tip;
  }

  /* ---------- 首页：天气 + 三条建议（数据都在 data/ 里） ---------- */

  if (page === 'index') {
    // 设置里存的城市/区县会顶掉天气假数据里的默认值
    var savedSettings = readJSON(SETTINGS_KEY);

    var weather = window.JRYI_WEATHER || { city: '杭州', condition: '阴天', items: [] };
    var city = savedSettings.city || weather.city;

    // 区县三种情况：存过就用存的；没存过区但存过城市 → 不知道区，留空；完全没存过设置 → 用天气默认区
    var district;
    if ('district' in savedSettings) district = savedSettings.district;
    else if (!savedSettings.city) district = weather.district;
    else district = '';

    var wTitle = document.getElementById('weather-title');
    if (wTitle) wTitle.textContent = '今天' + city + (district ? '·' + district : '') + '是' + weather.condition;

    var wList = document.getElementById('weather-list');
    if (wList && weather.items) {
      for (var wi = 0; wi < weather.items.length; wi++) {
        var wItem = weather.items[wi];
        var value = wItem.value;
        if (wItem.name === '城市') value = city;
        if (wItem.name === '区域') {
          if (!district) continue;      // 没有区县数据就不显示这一行
          value = district;
        }
        wList.appendChild(make('dt', wItem.name));
        var wDd = make('dd', value);
        if (wItem.name === '温度') wDd.className = 'temp';   // 温度单独放大
        wList.appendChild(wDd);
      }
    }

    var wMeta = document.getElementById('weather-meta');
    if (wMeta) wMeta.textContent = '更新于 ' + (weather.updatedAt || '—') + ' · 模拟数据';

    var host = document.getElementById('advice-list');
    var advice = window.JRYI_ADVICE || [];
    for (var ai = 0; ai < advice.length; ai++) {
      var one = advice[ai];

      var article = make('article');
      article.setAttribute('data-key', one.key);
      article.appendChild(make('h3', one.title));
      article.appendChild(make('p', one.text));

      var why = make('p');
      var whyLink = make('a', '为什么这么说 →');
      whyLink.href = 'card.html';
      why.appendChild(whyLink);
      article.appendChild(why);

      var row = make('p');
      var done = make('button', '照做了');
      done.type = 'button';
      done.setAttribute('data-value', 'done');
      var skip = make('button', '没照做');
      skip.type = 'button';
      skip.setAttribute('data-value', 'skip');
      row.appendChild(done);
      row.appendChild(skip);
      article.appendChild(row);

      host.appendChild(article);
    }

    // 「照做了 / 没照做」：接在渲染之后，才能找到刚画出来的按钮
    var articles = document.querySelectorAll('#advice-list article');
    for (var i = 0; i < articles.length; i++) {
      (function (article) {
        var key = article.getAttribute('data-key');
        var buttons = article.querySelectorAll('button');
        if (!key || buttons.length < 2) return;

        var today = readJSON(FEEDBACK_KEY)[todayKey()] || {};

        function paint() {
          for (var b = 0; b < buttons.length; b++) {
            var on = buttons[b].getAttribute('data-value') === today[key];
            buttons[b].setAttribute('aria-pressed', on ? 'true' : 'false');
          }
        }

        for (var b = 0; b < buttons.length; b++) {
          buttons[b].addEventListener('click', function () {
            var value = this.getAttribute('data-value');
            var all = readJSON(FEEDBACK_KEY);
            var day = all[todayKey()] || {};
            day[key] = day[key] === value ? '' : value;   // 再点一次就取消
            all[todayKey()] = day;
            writeJSON(FEEDBACK_KEY, all);
            today = day;
            paint();
          });
        }

        paint();
      })(articles[i]);
    }
  }

  /* ---------- 打卡：提交后写进 localStorage，再去记录页 ---------- */

  if (page === 'checkin') {
    var form = document.querySelector('form');

    if (form) {
      form.addEventListener('submit', function (event) {
        event.preventDefault();   // 先拦住默认的「刷新并清空」

        var tip = getTip(form);
        var mood = form.querySelector('input[name="mood"]:checked');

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
    var host2 = document.querySelector('section[aria-labelledby="findings-title"]');
    if (findings && host2) {
      var h2 = host2.querySelector('h2');
      host2.innerHTML = '';
      if (h2) host2.appendChild(h2);
      for (var f = 0; f < findings.length; f++) {
        var fArticle = make('article');
        fArticle.appendChild(make('h3', findings[f].title));
        fArticle.appendChild(make('p', findings[f].detail));
        var link = make('p');
        var a2 = make('a', '看依据 →');
        a2.href = findings[f].link;
        link.appendChild(a2);
        fArticle.appendChild(link);
        host2.appendChild(fArticle);
      }
    }
  }

  /* ---------- 个人档案：打开时回填，提交时保存 ---------- */

  if (page === 'profile') {
    var pForm = document.querySelector('form');

    if (pForm) {
      // 打开页面：把上次存的选择填回表单
      var savedProfile = readJSON(PROFILE_KEY);
      if (savedProfile.cold) pForm.querySelector('select[name="cold"]').value = savedProfile.cold;
      if (savedProfile.sleep) pForm.querySelector('select[name="sleep"]').value = savedProfile.sleep;
      var names = ['commute', 'stomach', 'skin'];
      for (var n = 0; n < names.length; n++) {
        if (savedProfile[names[n]]) {
          var radio = pForm.querySelector('input[name="' + names[n] + '"][value="' + savedProfile[names[n]] + '"]');
          if (radio) radio.checked = true;
        }
      }

      pForm.addEventListener('submit', function (event) {
        event.preventDefault();
        var saved = {
          cold: pForm.querySelector('select[name="cold"]').value,
          sleep: pForm.querySelector('select[name="sleep"]').value,
          commute: checkedValue(pForm, 'commute'),
          stomach: checkedValue(pForm, 'stomach'),
          skin: checkedValue(pForm, 'skin')
        };
        writeJSON(PROFILE_KEY, saved);
        getTip(pForm).textContent = '已保存，刷新页面也不会丢。';
      });
    }
  }

  /* ---------- 设置：打开时回填，提交时保存 ---------- */

  if (page === 'settings') {
    var sForm = document.querySelector('form');

    if (sForm) {
      var savedSettings = readJSON(SETTINGS_KEY);
      if (savedSettings.city) sForm.querySelector('[name="city"]').value = savedSettings.city;
      if (savedSettings.district) sForm.querySelector('[name="district"]').value = savedSettings.district;
      if (savedSettings.time) sForm.querySelector('input[name="time"]').value = savedSettings.time;
      if (savedSettings.way) {
        var wayRadio = sForm.querySelector('input[name="way"][value="' + savedSettings.way + '"]');
        if (wayRadio) wayRadio.checked = true;
      }

      // 「用当前位置」：浏览器只能给经纬度；经纬度→城市名要地图服务的接口，
      // 那是第二轮接接口时的事，这一轮先把坐标拿下来给用户看
      var locateBtn = sForm.querySelector('#locate');
      if (locateBtn && 'geolocation' in navigator) {
        locateBtn.addEventListener('click', function () {
          var tip = getTip(sForm);
          tip.textContent = '正在请求位置权限…';
          navigator.geolocation.getCurrentPosition(
            function (pos) {
              var lat = pos.coords.latitude.toFixed(2);
              var lng = pos.coords.longitude.toFixed(2);
              tip.textContent = '拿到了坐标：北纬 ' + lat + '，东经 ' + lng +
                '。城市名要地图服务才能翻译，先手动把城市填上。';
            },
            function () {
              tip.textContent = '没拿到位置（可能拒绝了授权，或浏览器不支持），直接手填城市名吧。';
            }
          );
        });
      }

      sForm.addEventListener('submit', function (event) {
        event.preventDefault();
        var saved = {
          city: sForm.querySelector('[name="city"]').value.trim(),
          district: sForm.querySelector('[name="district"]').value.trim(),
          time: sForm.querySelector('input[name="time"]').value,
          way: checkedValue(sForm, 'way')
        };
        writeJSON(SETTINGS_KEY, saved);
        getTip(sForm).textContent = saved.city
          ? '已保存。回首页看看天气标题变了没有。'
          : '已保存。城市还是空的，首页会先用默认城市。';
      });
    }
  }
})();
