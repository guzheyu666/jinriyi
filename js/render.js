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
  var ONBOARD_KEY = 'jryi.onboarded';     // 第一次进来的调查表：填完或跳过都记一笔，之后不再弹
  var MOOD = { 1: '很糟', 2: '不太好', 3: '一般', 4: '还不错', 5: '很好' };
  // 打卡页那些值 → 给人看的说法。简报里要把 head 翻译回「头沉、犯困」
  var BODY = { head: '头沉、犯困', stomach: '肠胃不舒服', skin: '出油或皮肤发紧', sleep: '没睡好' };
  var WEEK = ['日', '一', '二', '三', '四', '五', '六'];   // getDay() 的 0~6 对上星期几
  // 三条建议各配一个字做标签：穿 / 吃 / 做，扫一眼就知道是哪一类
  var ADVICE_TAG = { wear: '穿', eat: '吃', do: '做' };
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

  // 首页会把当天真实天气缓存到 jryi.weather.last；打卡时从这里取一份摘要存进记录。
  // 没有缓存（没开过首页）就返回 null —— 后面的分析会把这种天当「不知道」，不计入对比。
  function weatherSnapshot() {
    var box = null;
    try {
      box = JSON.parse(localStorage.getItem('jryi.weather.last'));
    } catch (e) {
      return null;
    }
    if (!box || !box.w || !box.w.items) return null;

    var w = box.w;
    function get(name) {
      for (var i = 0; i < w.items.length; i++) {
        if (w.items[i].name === name) return w.items[i].value;
      }
      return '';
    }
    function num(s) {
      var n = parseInt(String(s), 10);
      return isNaN(n) ? null : n;
    }

    var condition = w.condition || '';
    var sky = 'overcast';
    if (condition.indexOf('雪') >= 0) sky = 'snow';
    else if (condition.indexOf('雨') >= 0) sky = 'rain';
    else if (condition.indexOf('晴') >= 0) sky = 'sunny';
    else if (condition.indexOf('云') >= 0) sky = 'cloudy';

    var rainText = get('降水');
    return {
      sky: sky,
      temp: num(get('温度')),
      feel: num(get('体感')),
      humidity: num(get('湿度')),
      rain: !!(rainText && rainText.indexOf('没有') < 0),
      capturedAt: box.at || null
    };
  }

  // 第一次进来的调查表处理过没有（填完或跳过都算处理过）
  function hasOnboarded() {
    try {
      return localStorage.getItem(ONBOARD_KEY) === '1';
    } catch (e) {
      return false;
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
  /* 定位拿到坐标之后，顺手问一下这是哪儿。
     三处「用当前位置」都走这一个：没问到地名也把坐标交回去，
     因为能不能查到地名不该决定天气能不能查。 */
  function resolvePlace(pos) {
    var lat = Number(pos.coords.latitude.toFixed(4));
    var lon = Number(pos.coords.longitude.toFixed(4));
    var api = window.JRYI_WEATHER_API;
    if (!api || !api.reverse) return Promise.resolve({ lat: lat, lon: lon, place: null });
    return api.reverse(lat, lon).then(function (place) {
      return { lat: lat, lon: lon, place: place };
    }).catch(function () {
      return { lat: lat, lon: lon, place: null };
    });
  }

  // 地名拼成一行字：杭州 西湖区 / 杭州
  function placeLabel(place) {
    if (!place || !place.city) return '';
    return place.city + (place.district || '');   // 中文地名直接连着写，中间不要空格
  }

  function getTip(form) {
    var tip = form.querySelector('.tip');
    if (!tip) {
      tip = make('p', '', 'tip');
      form.appendChild(tip);
    }
    return tip;
  }

  // 空状态：一块虚线框 + 一句提示 + 一朵小云。哪块内容没数据就放一块，
  // 页面不白着，也顺手告诉用户是「确实没有」还是「没取到」。
  // 外面包一层 div 是为了让小云和文字排在一起，.empty-box 本身沿用原来的样式。
  function emptyBox(text) {
    var box = make('div', undefined, 'empty-wrap');
    box.appendChild(mascot());
    box.appendChild(make('p', text, 'empty-box'));
    return box;
  }

  // IP 形象：一朵带眼睛的小云。内联 SVG，颜色走 CSS 变量（--accent-soft / --ink），
  // 所以深色模式自动跟着变。只在「还没有内容」的地方露脸，不抢正事。
  function mascot() {
    var span = make('span', undefined, 'mascot-wrap');
    span.setAttribute('aria-hidden', 'true');
    span.innerHTML = '<svg class="mascot" viewBox="0 0 96 96">' +
      '<g fill="var(--accent-soft)">' +
      '<circle cx="34" cy="56" r="16"/><circle cx="60" cy="50" r="20"/>' +
      '<rect x="16" y="56" width="62" height="20" rx="10"/></g>' +
      '<g fill="var(--ink)"><circle cx="41" cy="60" r="3"/><circle cx="58" cy="60" r="3"/></g>' +
      '<path d="M45 68q4.5 3.6 9 0" stroke="var(--ink)" stroke-width="2.6" stroke-linecap="round" fill="none"/>' +
      '</svg>';
    return span;
  }

  // 建议分三档，照计划书表 3：前 6 次大众化、第 7 次起过渡、20 次以后贴身。
  // 只数「自己打的卡」——js/mock.js 那 9 天假数据不算，否则新人一进来就显示「过渡」，等于装懂。
  // 首页拿它决定用哪套文案、卡片页拿它决定档案那句怎么说，所以放在外面给两页共用。
  function stageInfo() {
    var all = readJSON(KEY);
    var n = 0;
    for (var k in all) {
      if (Object.prototype.hasOwnProperty.call(all, k)) n++;
    }
    if (n >= 20) return { id: 'close', name: '贴身', n: n, next: 0 };
    if (n >= 7) return { id: 'bridge', name: '过渡', n: n, next: 20 };
    return { id: 'mass', name: '大众化', n: n, next: 7 };
  }

  // 档案 → 一组人话短语。首页的 {profile} 占位符、知识卡里「你在档案里填的是…」都用它，
  // 免得两处各维护一份映射表。档案没填的字段自然就不出现。
  function profileSummary(p) {
    p = p || {};
    var cold = { very: '很怕冷', soso: '一般怕冷', warm: '不太怕冷' };
    var commute = { walk: '走路上下学', bike: '骑电动车', bus: '坐公交地铁' };
    var diet = { veg: '素食', halal: '清真', nofish: '不吃海鲜' };
    var exercise = { none: '基本不运动', light: '一周动一两次', high: '一周动三次以上' };
    var words = [];

    if (cold[p.cold]) words.push(cold[p.cold]);
    if (commute[p.commute]) words.push(commute[p.commute]);
    if (p.live === 'walk') words.push('走读要赶路');
    if (p.stomach === 'weak') words.push('肠胃偏弱');
    if (p.stomach === 'spicy') words.push('能吃辣');
    if (diet[p.diet]) words.push(diet[p.diet]);
    if (p.skin === 'oily') words.push('皮肤偏油');
    if (p.skin === 'dry') words.push('皮肤偏干');
    if (p.sleep === 'late') words.push('睡得晚');
    if (exercise[p.exercise]) words.push(exercise[p.exercise]);
    if (p.sun === 'like') words.push('阴天反而清净');
    if (p.sun === 'hate') words.push('阴天容易闷');

    return words;
  }

  /* ---------- 首页：天气 + 三条建议（数据都在 data/ 里） ---------- */
  if (page === 'index') {
    // 页头那个日期原来写死在 HTML 里（写着 12 月 3 日），打开就是旧的。这里改成跟着今天走
    var dateEl = document.querySelector('header time');
    if (dateEl) {
      var today = new Date();
      var mm = ('0' + (today.getMonth() + 1)).slice(-2);
      var dd = ('0' + today.getDate()).slice(-2);
      dateEl.setAttribute('datetime', today.getFullYear() + '-' + mm + '-' + dd);
      dateEl.textContent = today.getFullYear() + ' 年 ' + (today.getMonth() + 1) + ' 月 ' + today.getDate() + ' 日 星期' + WEEK[today.getDay()];
    }

    // 设置里存的城市/区县会顶掉天气假数据里的默认值
    var savedSettings = readJSON(SETTINGS_KEY);

    var weather = window.JRYI_WEATHER || { city: '杭州', condition: '阴天', items: [] };
    var city = savedSettings.city || weather.city;

    // 画到页面上的那份天气，建议文案和「一句提醒」都从它取数，不再写死
    var lastWeather = null;

    // 三张建议卡：改天气之后要拿它们刷新文案
    var adviceNodes = [];

    // 从当前天气里取一项的值，比如 wx('温度') → '19°C'
    function wx(name, dflt) {
      var items = (lastWeather && lastWeather.items) || [];
      for (var i = 0; i < items.length; i++) {
        if (items[i].name === name && items[i].value) return String(items[i].value);
      }
      return dflt || '';
    }

    // 天气 → 主卡底色。晴 / 多云 / 阴 / 雨 / 雪 各一套配色，具体颜色在 pages.css 里
    function skyOf(condition) {
      var t = condition || '';
      if (t.indexOf('雪') >= 0) return 'snow';
      if (t.indexOf('雨') >= 0) return 'rain';
      if (t.indexOf('晴') >= 0) return 'sunny';
      if (t.indexOf('云') >= 0) return 'cloudy';
      return 'overcast';
    }

    // 五套天气图形（内联 SVG，48×48，颜色跟 currentColor 走）。
    // 纯装饰：天气的文字信息在下面的 dl 里，读屏不需要它，所以 aria-hidden。
    var SKY_ART = {
      sunny: '<svg viewBox="0 0 48 48" aria-hidden="true" fill="none">' +
        '<circle cx="24" cy="24" r="7.5" fill="currentColor"/>' +
        '<g stroke="currentColor" stroke-width="2.2" stroke-linecap="round">' +
        '<path d="M24 6.5v5M24 36.5v5M6.5 24h5M36.5 24h5M11.7 11.7l3.5 3.5M32.8 32.8l3.5 3.5M36.3 11.7l-3.5 3.5M15.2 32.8l-3.5 3.5"/></g></svg>',

      cloudy: '<svg viewBox="0 0 48 48" aria-hidden="true" fill="none">' +
        '<circle cx="31" cy="15" r="6" fill="currentColor" opacity=".5"/>' +
        '<g fill="currentColor"><circle cx="18" cy="28" r="7"/><circle cx="28" cy="26" r="9"/>' +
        '<rect x="10" y="28" width="24" height="9" rx="4.5"/></g></svg>',

      overcast: '<svg viewBox="0 0 48 48" aria-hidden="true" fill="none">' +
        '<g fill="currentColor" opacity=".45"><circle cx="16" cy="18" r="5.5"/><circle cx="25" cy="17" r="7"/>' +
        '<rect x="9" y="18" width="22" height="7" rx="3.5"/></g>' +
        '<g fill="currentColor"><circle cx="20" cy="31" r="6.5"/><circle cx="30" cy="29" r="8"/>' +
        '<rect x="12" y="31" width="25" height="8" rx="4"/></g></svg>',

      rain: '<svg viewBox="0 0 48 48" aria-hidden="true" fill="none">' +
        '<g fill="currentColor"><circle cx="19" cy="21" r="7"/><circle cx="29" cy="19" r="8.5"/>' +
        '<rect x="11" y="21" width="25" height="8.5" rx="4.2"/></g>' +
        '<g stroke="currentColor" stroke-width="2.4" stroke-linecap="round">' +
        '<path d="M18 35l-2.2 5.5M25 35l-2.2 5.5M32 35l-2.2 5.5"/></g></svg>',

      snow: '<svg viewBox="0 0 48 48" aria-hidden="true" fill="none">' +
        '<g fill="currentColor"><circle cx="19" cy="21" r="7"/><circle cx="29" cy="19" r="8.5"/>' +
        '<rect x="11" y="21" width="25" height="8.5" rx="4.2"/></g>' +
        '<g fill="currentColor"><circle cx="17" cy="38" r="2"/><circle cx="24" cy="41" r="2"/>' +
        '<circle cx="31" cy="38" r="2"/></g></svg>'
    };

    // 温度从 0 滚到实际值，620ms，先快后慢。骨架屏（还没拿到数据）不滚，直接显示「—」。
    // 收尾必须落回原文，否则四舍五入会差 1 度。尊重系统的「减少动效」设置。
    function countUpTemp(dd, text) {
      var m = /^(\d+(?:\.\d+)?)(.*)$/.exec(String(text).trim());
      var still = !window.matchMedia || !window.matchMedia('(prefers-reduced-motion: no-preference)').matches;
      if (!m || still) { dd.textContent = text; return; }

      var target = parseFloat(m[1]), unit = m[2] || '', t0 = null, dur = 620;
      function frame(now) {
        if (t0 === null) t0 = now;
        var p = Math.min(1, (now - t0) / dur);
        var eased = 1 - Math.pow(1 - p, 3);
        dd.textContent = Math.round(target * eased) + unit;
        if (p < 1) requestAnimationFrame(frame);
        else dd.textContent = text;
      }
      requestAnimationFrame(frame);
    }

    // 上次拿到的真实天气存一份。下次进来先用它顶着，不用先画一个别的城市
    var WEATHER_CACHE = 'jryi.weather.';
    // 设置里点了「用当前位置」就用坐标查（城市名只用来显示）；否则按城市名查
    var useCoords = !!(savedSettings.useCoords && typeof savedSettings.lat === 'number' && typeof savedSettings.lon === 'number');
    var cityForWeather = useCoords
      ? ((savedSettings.city || '').trim() || '当前位置')
      : ((savedSettings.city || '').trim() || weather.city || '杭州');

    // 第一次进来：没城市、没定位、没缓存过天气、也没点过「跳过」—— 走一遍信息调查表。
    // 四步：位置 → 身体 → 吃喝作息 → 习惯与心情。填完写进档案，跳过就记一个标记不再打扰。
    (function onboarding() {
      var box = document.getElementById('first-visit');
      var form = document.getElementById('ob-form');
      if (!box || !form) return;

      if (savedSettings.city || useCoords) return;
      if (hasOnboarded()) return;

      var cache = null;
      try { cache = localStorage.getItem(WEATHER_CACHE + cityForWeather); } catch (e) { cache = null; }
      if (cache) return;

      var steps = form.querySelectorAll('.ob-step');
      var stepNames = ['你在哪', '你的身体', '吃喝与作息', '习惯与心情'];
      var stepNo = document.getElementById('ob-step-no');
      var stepName = document.getElementById('ob-step-name');
      var prevBtn = document.getElementById('ob-prev');
      var nextBtn = document.getElementById('ob-next');
      var skipBtn = document.getElementById('ob-skip');
      var total = steps.length;
      var cur = 1;

      function paint() {
        for (var i = 0; i < total; i++) {
          steps[i].hidden = Number(steps[i].getAttribute('data-step')) !== cur;
        }
        if (stepNo) stepNo.textContent = String(cur);
        if (stepName) stepName.textContent = stepNames[cur - 1] || '';
        if (prevBtn) prevBtn.hidden = cur === 1;
        if (nextBtn) nextBtn.textContent = cur === total ? '完成，看今天的建议' : '下一步';
        // 每换一步，把焦点移到这一步第一个能填的东西上，键盘用户不用自己找
        var firstInput = steps[cur - 1].querySelector('input, select');
        if (firstInput) firstInput.focus();
      }

      function done() {
        localStorage.setItem(ONBOARD_KEY, '1');
        location.reload();
      }

      function collectProfile() {
        var p = {};
        var selectFields = ['cold', 'sleep'];
        for (var i = 0; i < selectFields.length; i++) {
          var sel = form.querySelector('select[name="' + selectFields[i] + '"]');
          if (sel) p[selectFields[i]] = sel.value;
        }
        var radioFields = ['commute', 'live', 'stomach', 'diet', 'exercise', 'skin', 'sun'];
        for (var j = 0; j < radioFields.length; j++) {
          var v = checkedValue(form, radioFields[j]);
          if (v) p[radioFields[j]] = v;
        }
        return p;
      }

      // 定位拿到的坐标和地名：点了「用当前位置」才有效，手动改城市就作废
      var obUseCoords = false, obLat = null, obLon = null;
      var obCityInput = document.getElementById('ob-city');
      var obDistrictInput = document.getElementById('ob-district');
      if (obCityInput) {
        obCityInput.addEventListener('input', function () { obUseCoords = false; });
      }

      function saveSettings() {
        var cityEl = document.getElementById('ob-city');
        var districtEl = document.getElementById('ob-district');
        var city = cityEl ? cityEl.value.trim() : '';
        var district = districtEl ? districtEl.value.trim() : '';
        if (!city) return false;
        var st = readJSON(SETTINGS_KEY);
        st.city = city;
        st.district = district;
        // 定位拿到的坐标：只要没手动改过城市，就留着按坐标查天气
        if (obUseCoords && typeof obLat === 'number' && typeof obLon === 'number') {
          st.lat = obLat;
          st.lon = obLon;
          st.useCoords = true;
        } else {
          st.useCoords = false;
          delete st.lat;
          delete st.lon;
        }
        if (!st.way) st.way = 'in';
        if (!st.time) st.time = '07:30';
        writeJSON(SETTINGS_KEY, st);
        return true;
      }

      box.hidden = false;
      paint();

      form.addEventListener('submit', function (event) {
        event.preventDefault();
        if (cur < total) {
          cur += 1;
          paint();
          return;
        }
        writeJSON(PROFILE_KEY, collectProfile());
        saveSettings();
        done();
      });

      if (prevBtn) {
        prevBtn.addEventListener('click', function () {
          if (cur > 1) { cur -= 1; paint(); }
        });
      }

      if (skipBtn) {
        skipBtn.addEventListener('click', function () {
          localStorage.setItem(ONBOARD_KEY, '1');
          box.hidden = true;
        });
      }

      // 「用当前位置」：拿到坐标不等于知道自己在哪。
      // 先问出地名、填进上面的输入框、写在按钮下面，让人核对一眼再点下一步，
      // 不再一按就跳走 —— 那句「已记下当前位置」原来只在设置页出现，这里什么都没有。
      var locBtn = document.getElementById('ob-locate');
      if (locBtn && 'geolocation' in navigator) {
        locBtn.addEventListener('click', function () {
          locBtn.disabled = true;
          locBtn.textContent = '正在定位…';
          var tip = document.getElementById('ob-locate-tip');
          if (tip) { tip.hidden = false; tip.textContent = '正在确认你在哪个城市…'; }
          navigator.geolocation.getCurrentPosition(
            function (pos) {
              resolvePlace(pos).then(function (r) {
                obLat = r.lat;
                obLon = r.lon;
                obUseCoords = true;
                if (r.place) {
                  if (obCityInput && r.place.city) obCityInput.value = r.place.city;
                  if (obDistrictInput && r.place.district) obDistrictInput.value = r.place.district;
                }
                if (tip) {
                  tip.hidden = false;
                  tip.textContent = r.place
                    ? '已定位到：' + placeLabel(r.place) + '。不对就在上面手改。'
                    : '拿到坐标了，但没查到地名。上面手动填一个城市更稳妥。';
                }
                locBtn.disabled = false;
                locBtn.textContent = '重新定位';
              });
            },
            function () {
              locBtn.disabled = false;
              locBtn.textContent = '用当前位置';
              if (tip) {
                tip.hidden = false;
                tip.textContent = '没拿到位置（可能拒绝了授权）。上面手动填城市也一样。';
              }
            }
          );
        });
      } else if (locBtn) {
        locBtn.hidden = true;
      }
    })();

    // 首页天气卡上的「城市 / 区域」点开，弹小窗直接改位置（不用跳去设置页）
    (function changeCity() {
      var mask = document.getElementById('change-city');
      var list = document.getElementById('weather-list');
      if (!mask || !list) return;

      var form = document.getElementById('change-city-form');
      var cityInput = document.getElementById('cc-city');
      var districtInput = document.getElementById('cc-district');
      var locateBtn = document.getElementById('cc-locate');
      var cancelBtn = document.getElementById('cc-cancel');

      var lat = null, lon = null, useCoords = false;

      function open() {
        var st = readJSON(SETTINGS_KEY);
        cityInput.value = st.city || '';
        districtInput.value = st.district || '';
        lat = st.lat; lon = st.lon;
        useCoords = !!(st.useCoords && typeof st.lat === 'number' && typeof st.lon === 'number');
        var existing = form.querySelector('.tip');
        if (existing) existing.textContent = '';
        mask.hidden = false;
        cityInput.focus();
      }

      function close() { mask.hidden = true; }

      // 事件委托：天气卡会重画，所以把监听挂在不会变的 dl 上，点「城市/区域」按钮就打开
      list.addEventListener('click', function (e) {
        if (e.target.closest('.city-edit')) open();
      });

      // 手动改城市就放弃定位坐标（和设置页一个逻辑）
      cityInput.addEventListener('input', function () { useCoords = false; });

      if (locateBtn && 'geolocation' in navigator) {
        locateBtn.addEventListener('click', function () {
          var tip = getTip(form);
          tip.textContent = '正在请求位置权限…';
          locateBtn.disabled = true;
          navigator.geolocation.getCurrentPosition(
            function (pos) {
              resolvePlace(pos).then(function (r) {
                lat = r.lat;
                lon = r.lon;
                useCoords = true;
                if (r.place) {
                  if (r.place.city) cityInput.value = r.place.city;
                  if (r.place.district) districtInput.value = r.place.district;
                  tip.textContent = '已定位到：' + placeLabel(r.place) + '。点保存后生效。';
                } else {
                  tip.textContent = '拿到坐标了，但没查到地名。点保存后仍按定位查天气。';
                }
                locateBtn.disabled = false;
              });
            },
            function () {
              locateBtn.disabled = false;
              tip.textContent = '没拿到位置（可能拒绝了授权），直接手填城市名吧。';
            }
          );
        });
      }

      cancelBtn.addEventListener('click', close);
      mask.addEventListener('click', function (e) {
        if (e.target === mask) close();   // 点遮罩空白处也能关掉
      });

      form.addEventListener('submit', function (event) {
        event.preventDefault();
        var prev = readJSON(SETTINGS_KEY);
        var saved = {
          city: cityInput.value.trim(),
          district: districtInput.value.trim(),
          time: prev.time || '07:30',
          way: prev.way || 'in'
        };
        if (useCoords && typeof lat === 'number' && typeof lon === 'number') {
          saved.lat = lat; saved.lon = lon; saved.useCoords = true;
        }
        writeJSON(SETTINGS_KEY, saved);
        location.reload();
      });
    })();

    // 到点提醒：设置里填了时间、选了提醒方式，过了点还没看过今天的建议就冒一条
    (function reminder() {
      var box = document.getElementById('reminder');
      var text = document.getElementById('reminder-text');
      var ok = document.getElementById('reminder-ok');
      if (!box || !text || !ok) return;

      // 这段在 savedSettings 之前跑，所以自己读一次设置
      var st = readJSON(SETTINGS_KEY);
      var way = st.way || 'off';
      if (way === 'off') return;

      var at = st.time || '';
      if (!at) return;

      var now = new Date();
      var hhmm = ('0' + now.getHours()).slice(-2) + ':' + ('0' + now.getMinutes()).slice(-2);
      if (hhmm < at) return;                                   // 还没到点

      if (readJSON('jryi.reminded') === todayKey()) return;    // 今天已经提醒过 / 点过了

      text.textContent = at + ' 的提醒：今天的三条建议已经更新，出门前看一眼。';
      box.hidden = false;

      ok.addEventListener('click', function () {
        writeJSON('jryi.reminded', todayKey());
        box.hidden = true;
      });

      // 选了「浏览器通知」并且授权过，就顺手弹一条系统通知；没授权也不影响页面里的这条
      if (way === 'push' && 'Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification('今日宜', { body: '今天的三条建议已经更新，出门前看一眼。' });
        } catch (e) { /* 有些浏览器不允许不带用户手势弹通知，忽略 */ }
      }
    })();



    function readWeatherCache(name) {
      try {
        var box = JSON.parse(localStorage.getItem(WEATHER_CACHE + name));
        if (!box || !box.data) return null;
        box.data.stale = true;    // 这是上次的数据，底部那行要说明「正在刷新」
        return box.data;
      } catch (e) { return null; }
    }

    function saveWeatherCache(name, w) {
      try {
        localStorage.setItem(WEATHER_CACHE + name, JSON.stringify({ at: Date.now(), data: w }));
      } catch (e) { /* 存不下就算了，不影响页面 */ }
    }

    // 加载骨架：知道你在哪个城市，但数据还没回来。
    // 用模拟数据那几条的「标签」撑住版面，值全部写成「—」，所以不会闪出一组假数字，
    // 也不会因为后面数据到了、卡片突然长高而跳一下。
    function skeletonWeather(name, failed) {
      var base = (window.JRYI_WEATHER && window.JRYI_WEATHER.items) || [];
      var items = [];
      for (var i = 0; i < base.length; i++) {
        items.push({
          name: base[i].name,
          value: base[i].name === '城市' ? name : '—',
          wide: base[i].wide
        });
      }
      return { loading: true, failed: !!failed, city: name, condition: '', items: items, hours: [] };
    }

    // 天气卡整块由一个函数画：先画手上有的（缓存 / 骨架 / 模拟数据），接口回来再画一遍。
    // 两遍走同一个函数，样式不会走样。
    function paintWeather(w) {
      var items = w.items || [];
      var hasWeather = items.length > 0;

      // 卡片底色跟着天气走：这一页只有这一块是重色，颜色变了等于换了天
      var card = document.querySelector('section[aria-labelledby="weather-title"]');
      var sky = skyOf(w.condition);
      if (card) {
        card.setAttribute('data-sky', sky);
        card.setAttribute('data-loading', w.loading ? '1' : '0');   // 骨架屏的呼吸效果靠它
      }
      // 整页的底色也跟着变（晴天暖、雨天青、下雪泛白），别再是一成不变的青绿
      document.body.setAttribute('data-sky', sky);

      // 右上角那朵图形：只在真拿到天气时画，骨架阶段先空着，别画一个不存在的天气
      var artBox = document.getElementById('sky-art');
      if (artBox) artBox.innerHTML = (!w.loading && hasWeather && SKY_ART[sky]) ? SKY_ART[sky] : '';

      // 区县三种情况：设置里存过就用存的；没存过区但存过城市 → 不知道区，留空；
      // 完全没存过设置 → 用这份天气数据自带的区
      var district;
      if ('district' in savedSettings) district = savedSettings.district;
      else if (!savedSettings.city) district = w.district;
      else district = '';

      var wTitle = document.getElementById('weather-title');
      if (wTitle) {
        if (w.loading) {
          wTitle.textContent = w.failed
            ? (w.city + '的天气没取到')
            : ('正在获取' + w.city + '的天气…');
        } else {
          wTitle.textContent = hasWeather
            ? '今天' + (w.city || city) + (district || '') + '是' + w.condition
            : '今天还没拿到天气';
        }
      }

      var wList = document.getElementById('weather-list');
      if (wList) {
        wList.innerHTML = '';                 // 画第二遍之前先清掉第一遍的
        for (var wi = 0; wi < items.length; wi++) {
          var wItem = items[wi];
          var value = wItem.value;
          if (wItem.name === '城市') value = w.city || city;
          if (wItem.name === '区域') {
            if (!district) continue;          // 没有区县数据就不显示这一行
            value = district;
          }

          // 一行铺满的项：标签回到第一列，值从第二列铺到最右。
          // 没有区县时「城市」也铺满——否则少一格，后面几对会整体错位
          var span = wItem.wide || (wItem.name === '城市' && !district);

          var wDt = make('dt', wItem.name);
          if (wItem.wide) wDt.className = 'wide';
          if (wItem.name === '温度') wDt.className = 'temp-label';   // 这个标签要单独占一行
          wList.appendChild(wDt);

          // extra 是跟在值后面的小注，湿度就靠它显示成「59% 偏湿」
          var isPlace = (wItem.name === '城市' || wItem.name === '区域');
          var wDd = make('dd');

          if (isPlace) {
            // 城市 / 区域可以点开直接改：值包成一个按钮，扫一眼就知道能点
            var placeBtn = make('button', value, 'city-edit');
            placeBtn.type = 'button';
            placeBtn.setAttribute('aria-label', '更改位置');
            wDd.appendChild(placeBtn);
            if (wItem.extra) {
              placeBtn.appendChild(document.createTextNode(' '));
              placeBtn.appendChild(make('small', wItem.extra));
            }
          } else {
            wDd.textContent = value;
            if (wItem.extra) {
              wDd.appendChild(document.createTextNode(' '));
              wDd.appendChild(make('small', wItem.extra));   // 用 small 是为了让小注小一号、灰一点
            }
          }

          var cls = [];
          if (wItem.name === '温度') cls.push('temp');      // 温度单独放大
          if (span) cls.push('wide');
          // 特殊天气不是「无」的时候，单独用重点色标出来
          if (wItem.name === '特殊天气' && value !== '无') cls.push('warn');
          if (cls.length) wDd.className = cls.join(' ');

          // 温度这一个数滚一下：0 → 实际值。骨架屏和「—」都不滚。
          if (wItem.name === '温度' && hasWeather && !w.loading && !wItem.extra) {
            countUpTemp(wDd, value);
          }

          wList.appendChild(wDd);
        }
      }

      // 今天比昨天：拿两天的最低温比，一句话说清
      var diffEl = document.getElementById('weather-diff');
      if (diffEl) {
        var cmp = w.compare;
        if (cmp && typeof cmp.diff === 'number' && !w.loading) {
          diffEl.textContent = cmp.diff === 0
            ? ('和昨天差不多（昨天最高 ' + cmp.yMax + '°）')
            : (cmp.diff > 0
              ? ('比昨天高 ' + cmp.diff + '°')
              : ('比昨天低 ' + Math.abs(cmp.diff) + '°'));
          diffEl.hidden = false;
        } else {
          diffEl.hidden = true;
        }
      }

      // 接下来七天
      var weekBox = document.getElementById('week');
      var weekList = document.getElementById('week-list');
      if (weekBox && weekList) {
        var days = w.days || [];
        weekList.innerHTML = '';
        weekBox.hidden = days.length === 0;

        for (var di = 0; di < days.length; di++) {
          var li = document.createElement('li');

          li.appendChild(make('span', days[di].label, 'day-label'));

          var textCell = make('span', '', 'day-text');
          textCell.appendChild(document.createTextNode(days[di].text));
          if (days[di].rain !== null && days[di].rain !== undefined && days[di].rain >= 30) {
            // 前面加个点隔开：天气文字里本来就有「雨」，再直接拼「雨 55%」会变成「毛毛雨雨 55%」
            textCell.appendChild(make('span', '· 降水 ' + days[di].rain + '%', 'day-rain'));
          }
          li.appendChild(textCell);

          var tempCell = make('span', days[di].max + '°', 'day-temp');
          tempCell.appendChild(make('small', '/ ' + days[di].min + '°'));
          li.appendChild(tempCell);

          weekList.appendChild(li);
        }
      }

      // 接下来几小时：一格一个小时，横向排开、能左右滑
      var hoursHost = document.getElementById('weather-hours');
      if (hoursHost) {
        var hours = w.hours || [];

        // 模拟数据里的小时是写死的（18:00 起）。断网时也得跟现在对得上，所以按当前时间重排一遍
        if (!w.live && hours.length) {
          var nowD = new Date();
          var retimed = [];
          for (var hi0 = 0; hi0 < hours.length; hi0++) {
            var t0 = new Date(nowD.getTime() + (hi0 + 1) * 3600000);
            retimed.push({ time: ('0' + t0.getHours()).slice(-2) + ':00', temp: hours[hi0].temp, rain: hours[hi0].rain });
          }
          hours = retimed;
        }

        hoursHost.innerHTML = '';
        hoursHost.hidden = hours.length === 0;

        for (var hi = 0; hi < hours.length; hi++) {
          var cell = make('div', '', 'sky-hour');
          cell.appendChild(make('span', hours[hi].time, 'sky-hour-time'));
          cell.appendChild(make('span', hours[hi].temp + '°', 'sky-hour-temp'));
          // 降水概率小于 20% 就不写，一堆「0%」比没有还乱
          if (hours[hi].rain !== null && hours[hi].rain !== undefined && hours[hi].rain >= 20) {
            cell.appendChild(make('span', '雨 ' + hours[hi].rain + '%', 'sky-hour-rain'));
          }
          hoursHost.appendChild(cell);
        }
      }

      var wMeta = document.getElementById('weather-meta');
      if (wMeta) {
        // 没有更新时间时不要把「— · 」挂在句首：那行是给人看的，不是给程序看的
        var stamp = w.updatedAt ? w.updatedAt + ' 更新 · ' : '';
        if (w.loading) wMeta.textContent = w.failed ? '检查一下网络，刷新页面重试。' : '正在连天气接口，几秒后自动更新。';
        else if (!hasWeather) wMeta.textContent = '天气数据没取到，先看下面的建议和记录。';
        else if (w.stale) wMeta.textContent = stamp + '上次拿到的数据，正在刷新';
        else if (w.live) wMeta.textContent = stamp + 'Open-Meteo（' + (w.source || '默认模型') + '）';
        else wMeta.textContent = stamp + '示例数据';
      }

      // 记下「现在画的是哪份天气」：建议文案、一句提醒、知识卡都从这里取数
      if (!w.loading) {
        lastWeather = w;
        try {
          localStorage.setItem('jryi.weather.last', JSON.stringify({ at: Date.now(), w: w }));
        } catch (e) { /* 存不下来不影响页面 */ }
      }

      paintAside();
      refreshAdviceTexts();
    }

    // 「一句话提醒」：按今天的实际天气挑一句，不再是一句永远不变的话
    function paintAside() {
      var el = document.getElementById('aside-note');
      if (!el) return;

      var rain = wx('降水', '');
      var uv = wx('紫外线', '');
      var hum = parseInt(wx('湿度', ''), 10);
      var temp = parseInt(wx('温度', ''), 10);
      var feel = parseInt(wx('体感', ''), 10);
      var special = wx('特殊天气', '无');

      if (!lastWeather) {
        el.textContent = '还没拿到今天的天气，先按感觉来。';
      } else if (special && special !== '无') {
        el.textContent = '今天有' + special + '，出门多留一点时间。';
      } else if (rain && rain.indexOf('没有') < 0) {
        el.textContent = '今天有降水，出门带把伞，路上慢一点。';
      } else if (uv === '强' || uv === '很强') {
        el.textContent = '紫外线偏强，中午在外面待久了记得遮一下。';
      } else if (hum >= 80) {
        el.textContent = '闷湿的一天，屋里多开窗，别一直闷着。';
      } else if (!isNaN(temp) && !isNaN(feel) && temp - feel >= 3) {
        el.textContent = '体感比温度低不少，出门多带一件。';
      } else {
        el.textContent = '今天天气还算平稳，按平时的节奏来就行。';
      }

      // 档案里的「连着几天不见太阳你怎么样」：只在阴雨雪这些日照少的日子补一句。
      // 这是这个产品最想改的一点 —— 不预设「阴天心情就差」，怎么反应由用户自己说了算。
      var sunMood = readJSON(PROFILE_KEY).sun;
      var lowSun = skyOf((lastWeather || {}).condition || '') !== 'sunny';
      if (lastWeather && lowSun && (sunMood === 'like' || sunMood === 'hate')) {
        var extra = sunMood === 'like'
          ? '你说过阴天反而清净——今天可以把节奏放慢一点，留一段没人打扰的时间。'
          : '你填过连着阴天会闷，中午出去走十分钟，哪怕只是绕着楼走两圈。';
        el.textContent += ' ' + extra;
      }
    }

    // 当前处在哪一档（大众化 / 过渡 / 贴身）。这一行必须放在所有绘制之前：
    // 画天气时就会顺手调 askAI 去要 AI 那三条，而 askAI 里要用 STAGE.id。
    // 之前把它写在下面，askAI 拿到的是 undefined，一个 TypeError 就把后面
    // 三条建议、阶段条一起带走了——首页只剩天气。
    var STAGE = stageInfo();

    // 首屏先画手上有的东西，顺序是：上次的真实天气 → 骨架（知道城市、还没有数据）→ 模拟数据。
    // 只要设置里填了城市，就绝不先画 data/weather.js 里那个「杭州」，否则会先闪一个别的城市。
    var cachedWeather = readWeatherCache(cityForWeather);
    if (cachedWeather) {
      paintWeather(cachedWeather);
    } else if (savedSettings.city || useCoords) {
      paintWeather(skeletonWeather(cityForWeather));
    } else {
      paintWeather(weather);
    }

    // 真数据：先按城市名查经纬度，再取当前天气。成了就用它重画一遍并存起来；
    // 没成（断网、超时、城市名查不到）就保留刚才那遍，只在底部那行说一声
    if (window.JRYI_WEATHER_API) {
      var loadOpts = { city: cityForWeather, district: savedSettings.district };
      if (useCoords) {
        loadOpts.lat = savedSettings.lat;
        loadOpts.lon = savedSettings.lon;
      }
      window.JRYI_WEATHER_API.load(loadOpts)
        .then(function (live) {
          paintWeather(live);
          saveWeatherCache(cityForWeather, live);
        })
        .catch(function () {
          if (!cachedWeather && (savedSettings.city || useCoords)) {
            paintWeather(skeletonWeather(cityForWeather, true));   // 没数据又没缓存：明说没取到，别拿模拟数据冒充
            return;
          }
          var wMeta = document.getElementById('weather-meta');
          if (wMeta) wMeta.textContent = cachedWeather
            ? '天气接口没连上，显示的是上次拿到的数据。'
            : '天气接口没连上，先显示示例数据。';
        });
    }

    var host = document.getElementById('advice-list');
    var advice = window.JRYI_ADVICE || [];
    var savedProfile = readJSON(PROFILE_KEY);

    // 当前处在哪一档：上面已经算好，这里只是留个位置说明它为什么在那儿

    // 「换一条」换到第几条：按天重置，换过之后刷新页面还是那一条
    var PICK_KEY = 'jryi.advice.pick';
    var pickState = readJSON(PICK_KEY);
    if (!pickState.date || pickState.date !== todayKey()) pickState = { date: todayKey(), picks: {} };

    // 档案 → 文案：先看 main 那一层（换整句），再看 tail 那一层（补半句）。
    // 没填过的字段就当默认，所以不管档案是空的还是填了一半，都有话说。
    // 大众化阶段（打卡不满 7 次）只用通用文案：记录还太少，照档案「猜」就等于装懂。
    // 到第 7 次才开始把档案的说法用上，用户在阶段条上看得见这个过渡。
    // 最优先的是 AI 写好的那份（data/advice-ai.json），没有才走模板。
    function adviceText(item) {
      if (aiTexts && aiTexts[item.key]) return fillWeatherTokens(aiTexts[item.key]);

      var text = item.text;
      if (STAGE.id !== 'mass') {
        if (item.main && savedProfile[item.main.field] && item.main.texts[savedProfile[item.main.field]]) {
          text = item.main.texts[savedProfile[item.main.field]];
        }
        // tail 和 tail2 是按两个不同字段往后补的话，可以同时生效
        var tails = [item.tail, item.tail2];
        for (var ti = 0; ti < tails.length; ti++) {
          var t = tails[ti];
          if (t && savedProfile[t.field] && t.texts[savedProfile[t.field]]) {
            text += t.texts[savedProfile[t.field]];
          }
        }
      }
      return fillWeatherTokens(text);
    }

    // 文案里的 {temp}、{wind}、{profile} 换成当天真实的天气和用户档案
    function profileWords() {
      return profileSummary(savedProfile).join('、');
    }

    function fillWeatherTokens(text) {
      var t = wx('温度', '');
      var w = wx('风', '');
      // 天气还没拿到就别硬拼「外面 今天的气温」这种话，整段开头去掉
      var lead = (t && w) ? ('外面 ' + t + '、' + w + '：') : '';
      return String(text)
        .replace(/\{weatherLead\}/g, lead)
        .replace(/\{temp\}/g, t || '今天的气温')
        .replace(/\{wind\}/g, w || '现在的风')
        .replace(/\{profile\}/g, profileWords() || '你平时的情况');
    }

    // 天气换了以后，把还停在「按档案生成的那条」的卡刷新一遍；
    // 用户已经点了「换一条」的，别动人家看到的字
    function refreshAdviceTexts() {
      if (!aiTexts) askAI();          // 天气到手了，顺手试一次 AI 写好的那份
      for (var n = 0; n < adviceNodes.length; n++) {
        var node = adviceNodes[n];
        if (node.pick === 0) node.p.textContent = adviceText(node.item);
      }
    }

    /* ---------- AI 写好的三条建议（data/advice-ai.json） ----------
       文案是 GitHub Actions 每天先用模型写好、再提交进仓库的静态文件，
       前端只是读它。所以：不发请求给模型、不带 key、不受接口 CORS 影响，
       读不到就整段跳过，页面显示 data/advice.js 的模板，和以前完全一样。 */
    var aiTexts = null;        // 命中的那三条 { wear, eat, do }
    var aiAsked = '';          // 已经按哪个「天气|阶段」问过，避免重复

    function askAI() {
      if (!window.JRYI_AI) return;
      // 等真拿到天气（或退回模拟数据）再问：否则会是「阴天」那套稿子闪一下又换掉
      if (!lastWeather) return;

      var sky = skyOf(lastWeather.condition || '');
      var tag = sky + '|' + STAGE.id;
      if (aiAsked === tag) return;
      aiAsked = tag;

      window.JRYI_AI.load().then(function () {
        var got = window.JRYI_AI.pick(sky, STAGE.id);
        if (!got) return;

        aiTexts = got;
        // 直接改这三张卡，不走 refreshAdviceTexts，免得绕回自己
        for (var n = 0; n < adviceNodes.length; n++) {
          var node = adviceNodes[n];
          if (node.pick === 0) node.p.textContent = adviceText(node.item);
        }
        showAINote();
      }).catch(function () {
        // AI 那三条本来就是个加分项：读不到、解析失败都只是不显示，
        // 绝不能让一个 nice-to-have 把模板文案一起拖下水。
      });
    }

    // 页面上一行小字：说明这三条是模型写的、什么时候写的，用户可以自己核对
    function showAINote() {
      var el = document.getElementById('ai-note');
      if (!el || !aiTexts) return;

      var info = (window.JRYI_AI.info && window.JRYI_AI.info()) || null;
      var when = '';
      if (info && info.generatedAt) {
        var d = new Date(info.generatedAt);
        if (!isNaN(d.getTime())) {
          when = ' · ' + (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 ' +
            ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ' 生成';
        }
      }
      el.textContent = '这三条由 AI 写（' + ((info && info.model) || '模型') + when +
        '）· 依据仍是上面的天气和你填的档案，可以自己核对。';
      el.hidden = false;
    }

    for (var ai = 0; ai < advice.length; ai++) {
      var one = advice[ai];

      var article = make('article');
      article.setAttribute('data-key', one.key);

      // 标题前面挂一个字（穿 / 吃 / 做）：三张卡一眼分得清是哪一类
      var h3 = make('h3');
      h3.appendChild(make('span', ADVICE_TAG[one.key] || '', 'advice-tag'));
      h3.appendChild(document.createTextNode(one.title));
      article.appendChild(h3);

      // 0 = 按档案生成的那条；1、2、3… 是 more 里的备选
      var pick = pickState.picks[one.key] || 0;
      if (!one.more || pick > one.more.length || pick < 0) pick = 0;

      var textP = make('p', pick === 0 ? adviceText(one) : one.more[pick - 1]);
      textP.setAttribute('aria-live', 'polite');   // 换了一条，读屏也会念出来
      article.appendChild(textP);

      // 每条建议后面挂一个来源标签。这个产品的主张是「每句话都说得出为什么」，
      // 只写一句「为什么这么说」看不出来，把依据名摆出来才一眼可见。
      article.appendChild(make('p', '依据：' + (one.basis || '公开气象指数与常见常识'), 'advice-basis'));

      var node = { item: one, p: textP, pick: pick };
      adviceNodes.push(node);

      var actions = make('p', '', 'advice-actions');
      var whyLink = make('a', '为什么这么说');
      whyLink.href = 'card.html?key=' + one.key;   // 带上 key，知识卡才知道该显示哪一张
      actions.appendChild(whyLink);

      if (one.more && one.more.length) {
        var moreBtn = make('button', '换一条', 'advice-more');
        moreBtn.type = 'button';
        moreBtn.setAttribute('aria-label', '换一条「' + one.title + '」的建议');
        (function (n, btn) {
          btn.addEventListener('click', function () {
            var st = readJSON(PICK_KEY);
            if (!st.date || st.date !== todayKey()) st = { date: todayKey(), picks: {} };
            var cur = st.picks[n.item.key] || 0;
            cur = (cur + 1) % (n.item.more.length + 1);
            st.picks[n.item.key] = cur;
            writeJSON(PICK_KEY, st);

            n.pick = cur;   // 记下来，天气变了刷新文案时别覆盖用户选的这条
            n.p.textContent = cur === 0 ? adviceText(n.item) : n.item.more[cur - 1];
            n.p.classList.remove('swap');     // 先摘掉再重排，动画才会重放
            void n.p.offsetWidth;
            n.p.classList.add('swap');
          });
        })(node, moreBtn);
        actions.appendChild(moreBtn);
      }

      article.appendChild(actions);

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

    // 一条建议都没有（data/advice.js 被清空或删掉）时，别留一片白
    if (host && advice.length === 0) {
      host.appendChild(emptyBox('今天的三条建议还没生成，等一会儿刷新看看。'));
    }

    // 阶段条：说清现在用的是哪一档、还差几次换档。这是「从大众到个人」唯一看得见的地方，
    // 也是计划书表 3 的落地——不给徽章，用户就以为建议一直是同一套话。
    (function paintStage() {
      var el = document.getElementById('stage-note');
      if (!el) return;

      var say = {
        mass: '只用公开气象指数和常见常识，记录还太少，先不猜你的档案。',
        bridge: '已经开始用你填的档案了：同样是阴天，说法会跟着你的情况变。',
        close: '档案用得最足的一档：说法基本按你的情况来，常识只做兜底。'
      };

      // 三段进度：一行小字说不清「我现在第几档」，画出来一眼就懂。
      // 当前这一段实心，其余的淡掉。
      var steps = [
        { id: 'mass', name: '大众化' },
        { id: 'bridge', name: '过渡' },
        { id: 'close', name: '贴身' }
      ];
      var track = make('span', '', 'stage-track');
      track.setAttribute('aria-hidden', 'true');    // 档位文字里已经说清了，图形不必再读一遍
      for (var si = 0; si < steps.length; si++) {
        var seg = make('i', '', 'stage-seg');
        if (steps[si].id === STAGE.id) seg.className = 'stage-seg is-now';
        track.appendChild(seg);
      }

      // 一次都没打过卡：就直说「还没记录」，别再解释示例数据的事了
      // ——记录页现在只在本人主动点开时才显示示例，默认是空的
      if (STAGE.n === 0) {
        el.setAttribute('data-stage', 'mass');
        el.textContent = '还没打过卡，先按通用建议来。满 7 次才开始按你的档案说。';
        el.insertBefore(track, el.firstChild);
        el.insertBefore(document.createTextNode(' '), el.firstChild.nextSibling);
        var go0 = make('a', '去打卡');
        go0.href = 'checkin.html';
        el.appendChild(document.createTextNode(' '));
        el.appendChild(go0);
        return;
      }

      var count = STAGE.next
        ? '已记录 ' + STAGE.n + ' 次，再记 ' + (STAGE.next - STAGE.n) + ' 次换到下一档。'
        : '已记录 ' + STAGE.n + ' 次。';

      el.setAttribute('data-stage', STAGE.id);
      el.textContent = '现在是「' + STAGE.name + '」阶段，' + say[STAGE.id] + ' ' + count;
      el.insertBefore(track, el.firstChild);
      el.insertBefore(document.createTextNode(' '), el.firstChild.nextSibling);

      if (STAGE.next) {
        el.appendChild(document.createTextNode(' '));
        var go = make('a', '去打卡');
        go.href = 'checkin.html';
        el.appendChild(go);
      }
    })();

    // 「照做了 / 没照做」：接在渲染之后，才能找到刚画出来的按钮。
    // 只认带 data-value 的按钮——否则「换一条」这种卡内按钮会被一起接上，
    // 点它会往反馈里写一个 null，还平白多出个按下样式。
    var articles = document.querySelectorAll('#advice-list article');
    for (var i = 0; i < articles.length; i++) {
      (function (article) {
        var key = article.getAttribute('data-key');
        var buttons = article.querySelectorAll('button[data-value]');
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

  /* ---------- 知识卡：先按地址上的 ?key= 换成对应的那张，再管「这张卡说得对吗」 ---------- */

  if (page === 'card') {
    var VOTE_KEY = 'jryi.vote';

    // 地址上带的是 ?key=wear / eat / do，跟 data/advice.js 里的 key 对上。
    // 没带（比如从「我的记录」点过来）或者写错了，就退回第一条「穿什么」。
    var cardKey = 'wear';
    var keyMatch = location.search.match(/[?&]key=([a-z]+)/);
    if (keyMatch) cardKey = keyMatch[1];

    var allCards = window.JRYI_CARDS || {};
    var card = allCards[cardKey] || allCards.wear;

    // 知识卡里的天气数值和档案描述都不是写死的：
    // 天气取首页缓存的那一份（没有就用 data/weather.js），档案取用户存的那份
    function lastWeatherItems() {
      try {
        var box = JSON.parse(localStorage.getItem('jryi.weather.last'));
        if (box && box.w && box.w.items) return box.w.items;
      } catch (e) { /* 没缓存就往下走 */ }
      return (window.JRYI_WEATHER && window.JRYI_WEATHER.items) || [];
    }

    function tokenValue(items, name, dflt) {
      for (var i = 0; i < items.length; i++) {
        if (items[i].name === name && items[i].value) return String(items[i].value);
      }
      return dflt;
    }

    function profilePhrase() {
      var words = profileSummary(readJSON(PROFILE_KEY));
      if (!words.length) return '你还没填过档案，先按大多数人的情况来给。';
      // 首页在大众化阶段不拿档案说事，知识卡也不能自己打自己脸：这里跟首页保持一致
      if (stageInfo().id === 'mass') {
        return '记录还少，先按大多数人的情况来说；等打卡攒到第 7 次，再按你在档案里填的「' + words.join('、') + '」来说。';
      }
      return '你在档案里填的是「' + words.join('、') + '」，所以';
    }

    function fillCardTokens(text) {
      var items = lastWeatherItems();
      var t = tokenValue(items, '温度', '');
      var w = tokenValue(items, '风', '');
      var h = tokenValue(items, '湿度', '');
      var haveWeather = !!(t && w);

      var map = {
        weatherText: haveWeather ? ('现在外面 ' + t + '、' + w + '，湿度 ' + (h || '—') + '。') : '现在还没拿到今天的天气数据。',
        humidityText: h ? ('湿度 ' + h + '，') : '',
        profileText: profilePhrase(),
        temp: t || '今天的气温',
        wind: w || '现在的风',
        humidity: h || '现在的湿度'
      };
      return String(text).replace(/\{(\w+)\}/g, function (whole, key) {
        return map[key] !== undefined ? map[key] : whole;
      });
    }

    if (card) {
      document.title = card.title + ' · 依据 · 今日宜';

      var cardTitle = document.getElementById('card-title');
      if (cardTitle) cardTitle.textContent = card.title + ' · 依据';

      var basisText = document.getElementById('basis-text');
      if (basisText) basisText.textContent = fillCardTokens(card.basis);

      var otherText = document.getElementById('other-text');
      if (otherText) otherText.textContent = card.other;

      // 有来源就列四行（资料名、抓取日期、域名可点、一句演示提醒）；没有就换成「暂时没找到可靠依据」
      var sourceList = document.getElementById('source-list');
      var sourceEmpty = document.getElementById('source-empty');
      if (card.source) {
        if (sourceList) {
          sourceList.innerHTML = '';
          sourceList.appendChild(make('li', card.source.title));
          sourceList.appendChild(make('li', '抓取日期：' + card.source.fetched));

          // 域名做成外链：评委真点得开，比一行纯文字可信
          var domainLi = make('li');
          domainLi.appendChild(document.createTextNode('来源域名：'));
          if (card.source.url) {
            var outLink = make('a', card.source.domain);
            outLink.href = card.source.url;
            outLink.target = '_blank';
            outLink.rel = 'noopener noreferrer';
            domainLi.appendChild(outLink);
          } else {
            domainLi.appendChild(document.createTextNode(card.source.domain));
          }
          sourceList.appendChild(domainLi);

          // 别让人把演示数据当成真查过的文献：这行就是承认
          sourceList.appendChild(make('li', '本轮的机构名和日期是演示用的，不代表真实抓取。', 'source-note'));

          sourceList.hidden = false;
        }
        if (sourceEmpty) sourceEmpty.hidden = true;
      } else {
        if (sourceList) sourceList.hidden = true;
        if (sourceEmpty) sourceEmpty.hidden = false;
      }
    } else {
      // data/cards.js 整个没加载上：别显示一张空白卡片，直接说这张还没写
      document.title = '这张卡还没写 · 今日宜';
      var noCardTitle = document.getElementById('card-title');
      if (noCardTitle) noCardTitle.textContent = '这张卡还没写';
      var noBasis = document.getElementById('basis-text');
      if (noBasis) noBasis.textContent = '这条建议的说明还没整理出来，先回去看别的建议。';
      var noList = document.getElementById('source-list');
      if (noList) noList.hidden = true;
      var noEmpty = document.getElementById('source-empty');
      if (noEmpty) {
        noEmpty.hidden = false;
        noEmpty.textContent = '暂时没找到可靠依据。';
      }
      var noOther = document.getElementById('other-text');
      if (noOther) {
        noOther.textContent = '';
        noOther.parentNode.hidden = true;   // 整节「也可能是别的原因」一起收起来，别留个空标题
      }
    }

    var voteBox = document.querySelector('section[aria-labelledby="vote-title"]');

    if (voteBox) {
      var voteButtons = voteBox.querySelectorAll('button[data-value]');
      var voteTip = voteBox.querySelector('.vote-tip');
      var votes = readJSON(VOTE_KEY);
      var myVote = votes[cardKey] || '';   // 每张卡记自己那一票

      function paintVote() {
        for (var b = 0; b < voteButtons.length; b++) {
          var on = voteButtons[b].getAttribute('data-value') === myVote;
          voteButtons[b].setAttribute('aria-pressed', on ? 'true' : 'false');
        }
        if (voteTip) {
          voteTip.hidden = !myVote;
          if (myVote === 'right') voteTip.textContent = '记下了：这张卡说得对，谢谢你。';
          else if (myVote === 'wrong') voteTip.textContent = '记下了：这张卡说错了，我们会去核对依据。';
        }
      }

      for (var v = 0; v < voteButtons.length; v++) {
        voteButtons[v].addEventListener('click', function () {
          var value = this.getAttribute('data-value');
          myVote = myVote === value ? '' : value;   // 再点一次 = 取消
          votes = readJSON(VOTE_KEY);
          votes[cardKey] = myVote;
          writeJSON(VOTE_KEY, votes);
          paintVote();
        });
      }

      paintVote();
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

        // 因子：学 Daylio / Bearable —— 除了「我今天怎么样」，「今天发生了什么」也要记
        var factors = [];
        var fboxes = form.querySelectorAll('input[name="factor"]:checked');
        for (var k = 0; k < fboxes.length; k++) factors.push(fboxes[k].value);

        var note = form.querySelector('textarea[name="note"]');
        var all = readJSON(KEY);
        all[todayKey()] = {
          mood: Number(mood.value),
          body: body,
          factors: factors,
          weather: weatherSnapshot(),   // 当天的天气一起存：没有这个就永远算不出「天气 × 身体」
          note: note ? note.value.trim() : ''
        };
        writeJSON(KEY, all);

        tip.textContent = '记下了，正在带你去我的记录…';
        tip.setAttribute('data-ok', '1');   // 交给 CSS 做一个小小的「落定」动画
        setTimeout(function () { location.href = 'record.html'; }, 700);
      });

      // 备注字数：maxlength 负责拦住超长，这里只实时显示还剩多少字
      var noteBox = form.querySelector('textarea[name="note"]');
      var counter = form.querySelector('p.counter');
      if (noteBox && counter) {
        var maxLen = Number(noteBox.getAttribute('maxlength')) || 200;
        function updateCount() {
          counter.textContent = '还能写 ' + (maxLen - noteBox.value.length) + ' 字';
        }
        noteBox.addEventListener('input', updateCount);
        updateCount();
      }
    }
  }

  /* ---------- 我的记录：把数据渲染成日历 ---------- */

  if (page === 'record') {
    var stored = readJSON(KEY);
    var hasOwn = Object.keys(stored).length > 0;

    // 示例数据只在本人点过「先看看」时才出现，而且页面上会一直挂着「这不是你的」标记。
    // 不能默认拿示例数据顶上：一个刚打开的人，记录本来就该是空的。
    // 拿别人的记录当成「你的记录」，这个产品所有「说得出来为什么」的话就都白说了。
    var DEMO_KEY = 'jryi.demo';
    var demoOn = false;
    try { demoOn = localStorage.getItem(DEMO_KEY) === '1'; } catch (e) {}
    var mockRecords = (window.JRYI_MOCK && window.JRYI_MOCK.checkins) ? window.JRYI_MOCK.checkins : {};
    var isDemo = !hasOwn && demoOn && Object.keys(mockRecords).length > 0;

    var records = isDemo ? mockRecords : stored;
    // 示例模式下连「照做了」的答案也一起换成示例的，否则这块永远是空的
    var feedbackAll = isDemo ? ((window.JRYI_MOCK && window.JRYI_MOCK.feedback) || {})
      : readJSON(FEEDBACK_KEY);

    // 顶部两块提示：什么都没有的时候教他去打第一次卡；示例模式下一直标着「这不是你的」
    var demoEmpty = document.getElementById('demo-empty');
    var demoBanner = document.getElementById('demo-banner');
    if (demoEmpty) demoEmpty.hidden = hasOwn || isDemo;
    if (demoBanner) demoBanner.hidden = !isDemo;

    var demoLoadBtn = document.getElementById('demo-load');
    if (demoLoadBtn) demoLoadBtn.addEventListener('click', function () {
      try { localStorage.setItem(DEMO_KEY, '1'); } catch (e) {}
      location.reload();
    });
    var demoClearBtn = document.getElementById('demo-clear');
    if (demoClearBtn) demoClearBtn.addEventListener('click', function () {
      try { localStorage.removeItem(DEMO_KEY); } catch (e) {}
      location.reload();
    });

    var title = document.getElementById('calendar-title');
    var caption = document.querySelector('table caption');
    var tbody = document.querySelector('table tbody');
    var now = new Date();

    // 现在看的是哪个月。翻月只改这两个数，再按新月份重画一遍表格
    var view = { year: now.getFullYear(), month: now.getMonth() };   // month: 0 = 一月

    function renderCalendar() {
      var year = view.year;
      var month = view.month;

      if (title) title.textContent = year + ' 年 ' + (month + 1) + ' 月';
      if (caption) caption.textContent = (month + 1) + ' 月的心情和身体记录，点某一天可以看那天的简报';
      if (!tbody) return;

      tbody.innerHTML = '';

      var firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;  // 周一当第一列
      var daysInMonth = new Date(year, month + 1, 0).getDate();
      var cells = firstWeekday + daysInMonth;
      var day = 1;
      var monthHasRecord = false;   // 这个月有没有记录，画完决定要不要显示空状态

      for (var row = 0; row < Math.ceil(cells / 7); row++) {
        var tr = make('tr');
        for (var col = 0; col < 7; col++) {
          var index = row * 7 + col;
          if (index < firstWeekday || day > daysInMonth) {
            tr.appendChild(make('td'));       // 这个月之外的空格
            continue;
          }

          var key = year + '-' + ('0' + (month + 1)).slice(-2) + '-' + ('0' + day).slice(-2);
          var record = records[key];
          var td = make('td');

          if (record) {
            monthHasRecord = true;
            var a = make('a', String(day));
            a.href = '#' + key;                 // 没有 JS 时至少能跳到那格
            a.setAttribute('data-day', key);    // 点它的时候靠这个知道点的是哪一天
            a.appendChild(make('i', MOOD[record.mood] || ''));
            td.appendChild(a);
            td.setAttribute('data-mood', String(record.mood));
          } else if (key === todayKey()) {
            // 今天还没记：格子直接链到打卡页，点一下就去记
            var go = make('a', String(day));
            go.href = 'checkin.html';
            td.appendChild(go);
          } else {
            td.textContent = String(day);
          }

          // 今天的格子描一圈重点色，一眼找到自己在哪
          if (key === todayKey()) td.setAttribute('data-today', '1');

          // 那天点过「照做了/没照做」的，格子上点一个小点（实心=照做了，空心=没照做）
          var fb = feedbackAll[key] || {};
          var fbDone = (fb.wear === 'done' || fb.eat === 'done' || fb.do === 'done');
          var fbSkip = (fb.wear === 'skip' || fb.eat === 'skip' || fb.do === 'skip');
          if (fbDone) td.setAttribute('data-fb', 'done');
          else if (fbSkip) td.setAttribute('data-fb', 'skip');

          tr.appendChild(td);
          day++;
        }
        tbody.appendChild(tr);
      }

      // 这个月一条记录都没有时，在表格下面补一句，别让人以为页面坏了
      var emptyTip = document.getElementById('calendar-empty');
      if (emptyTip) emptyTip.hidden = monthHasRecord;

      // 翻月有边界：不能翻到未来，最多往回两年。到头的那个按钮直接禁用
      var nowM = new Date();
      var atCurrent = (year === nowM.getFullYear() && month === nowM.getMonth());
      var monthsBack = (nowM.getFullYear() - year) * 12 + (nowM.getMonth() - month);
      var prevBtnEl = document.getElementById('prev-month');
      var nextBtnEl = document.getElementById('next-month');
      if (prevBtnEl) prevBtnEl.disabled = monthsBack >= 24;
      if (nextBtnEl) nextBtnEl.disabled = atCurrent;
    }

    renderCalendar();

    /* ---------- 某一天的简报：点日历上有记录的那天才出现 ---------- */

    var brief = document.getElementById('day-brief');
    var briefTitle = document.getElementById('day-brief-title');
    var briefList = document.getElementById('day-brief-list');
    var briefNote = document.getElementById('day-brief-note');

    // 收起简报，顺手把格子上「选中」的记号擦掉
    function hideBrief() {
      if (brief) brief.hidden = true;
      if (!tbody) return;
      var marked = tbody.querySelectorAll('td[data-selected]');
      for (var m = 0; m < marked.length; m++) marked[m].removeAttribute('data-selected');
    }

    function showDay(key) {
      var record = records[key];
      if (!record || !brief) return;

      var parts = key.split('-');                            // '2026-12-03' → ['2026','12','03']
      var year = Number(parts[0]);
      var month = Number(parts[1]);
      var day = Number(parts[2]);

      briefTitle.textContent = year + ' 年 ' + month + ' 月 ' + day + ' 日 · 星期' + WEEK[new Date(year, month - 1, day).getDay()];

      // 两行：心情、身体。身体可能勾了不止一项，翻译成中文再用顿号连起来
      briefList.innerHTML = '';
      briefList.appendChild(make('dt', '心情'));
      briefList.appendChild(make('dd', MOOD[record.mood] || '没记'));

      var bodyText = '没有不适';
      if (record.body && record.body.length) {
        var words = [];
        for (var b = 0; b < record.body.length; b++) words.push(BODY[record.body[b]] || record.body[b]);
        bodyText = words.join('、');
      }
      briefList.appendChild(make('dt', '身体'));
      briefList.appendChild(make('dd', bodyText));

      briefNote.textContent = record.note ? '备注：' + record.note : '那天没写备注。';

      // 那天对三条建议的反馈，有哪条写哪条
      var fb = feedbackAll[key] || {};
      var said = [];
      if (fb.wear) said.push('穿：' + (fb.wear === 'done' ? '照做了' : '没照做'));
      if (fb.eat) said.push('吃：' + (fb.eat === 'done' ? '照做了' : '没照做'));
      if (fb.do) said.push('做：' + (fb.do === 'done' ? '照做了' : '没照做'));
      if (said.length) briefNote.textContent += '　那天' + said.join('，') + '。';

      // 依据跳哪张卡，按那天勾的身体情况来：肠胃/皮肤 → 吃的卡，头沉/没睡好 → 做的卡
      var briefLink = document.getElementById('day-brief-link');
      if (briefLink) {
        var body = record.body || [];
        var key = 'wear';
        if (body.indexOf('stomach') >= 0 || body.indexOf('skin') >= 0) key = 'eat';
        else if (body.indexOf('head') >= 0 || body.indexOf('sleep') >= 0) key = 'do';
        briefLink.href = 'card.html?key=' + key;
      }

      brief.hidden = false;
    }

    // 事件委托：只在 tbody 上挂一个监听，就管得住所有日期。
    // 格子是每次翻月重画的，一个个挂监听的话，翻一次月就得重挂一遍。
    if (tbody) {
      tbody.addEventListener('click', function (event) {
        var link = event.target.closest('a[data-day]');
        if (!link) return;
        event.preventDefault();
        hideBrief();
        showDay(link.getAttribute('data-day'));
        link.parentNode.setAttribute('data-selected', '1');   // parentNode 就是那一格 <td>
      });
    }

    // 翻月。整年拆成「第几个月」来算，跨年才不会错：12 月的下一个月是明年 1 月
    function moveMonth(delta) {
      var total = view.year * 12 + view.month + delta;
      view.year = Math.floor(total / 12);
      view.month = ((total % 12) + 12) % 12;
      hideBrief();   // 换了月份，之前点开的那天已经不在眼前了，简报收起来
      renderCalendar();
    }

    var prevBtn = document.getElementById('prev-month');
    var nextBtn = document.getElementById('next-month');
    if (prevBtn) prevBtn.addEventListener('click', function () { moveMonth(-1); });
    if (nextBtn) nextBtn.addEventListener('click', function () { moveMonth(1); });

    /* ---------- 发现：从「有该因子」和「没有该因子」两组里比出来 ----------
       这是 Bearable / Daylio 那一套：不数「出现了几次」，而是问
       「有这个条件的时候，是不是更常出现」——没这个条件的那组就是对照。
       样本少就直说样本少，不硬给结论。 */
    var SYMPTOMS = {
      head: { label: '头沉、犯困', key: 'do' },
      stomach: { label: '肠胃不舒服', key: 'eat' },
      skin: { label: '出油或皮肤发紧', key: 'eat' },
      sleep: { label: '没睡好', key: 'do' }
    };

    // 因子分两种：天气算出来的（打卡时存下的快照），和当天自己勾的
    var FACTORS = [
      { id: 'humid', name: '闷湿天', why: '湿度 ≥ 80%', kind: 'weather',
        on: function (r) { return r.weather.humidity >= 80; } },
      { id: 'dry', name: '干燥天', why: '湿度 ≤ 45%', kind: 'weather',
        on: function (r) { return r.weather.humidity <= 45; } },
      { id: 'rain', name: '下雨天', why: '有降水', kind: 'weather',
        on: function (r) { return r.weather.rain; } },
      { id: 'nosun', name: '阴天', why: '不见太阳', kind: 'weather',
        on: function (r) { return r.weather.sky === 'overcast'; } },
      { id: 'freeze', name: '体感明显更低', why: '体感比温度低 3 度以上', kind: 'weather',
        on: function (r) { return r.weather.temp - r.weather.feel >= 3; } },
      { id: 'bad_sleep', name: '没睡好的日子', why: '自己勾的', kind: 'factor',
        on: function (r) { return r.factors.indexOf('bad_sleep') >= 0; } },
      { id: 'out_long', name: '出门很久的日子', why: '自己勾的', kind: 'factor',
        on: function (r) { return r.factors.indexOf('out_long') >= 0; } },
      { id: 'exercise', name: '运动了的日子', why: '自己勾的', kind: 'factor', good: true,
        on: function (r) { return r.factors.indexOf('exercise') >= 0; } },
      { id: 'caffeine', name: '喝了咖啡／奶茶的日子', why: '自己勾的', kind: 'factor',
        on: function (r) { return r.factors.indexOf('caffeine') >= 0; } },
      { id: 'ac', name: '一直开空调的日子', why: '自己勾的', kind: 'factor',
        on: function (r) { return r.factors.indexOf('ac') >= 0; } }
    ];

    // 置信度三档，算法跟 Daylio 一个思路：样本够不够，先看两组各有几天
    function confidenceOf(nWith, nWithout) {
      if (nWith >= 8 && nWithout >= 5) return { level: 'high', label: '较可信', weight: 3 };
      if (nWith >= 4 && nWithout >= 3) return { level: 'medium', label: '初步迹象', weight: 2 };
      if (nWith >= 2 && nWithout >= 2) return { level: 'low', label: '样本偏少', weight: 1 };
      return null;
    }

    function pctText(k, n) {
      return n ? (k + ' 天里 ' + Math.round(k / n * 100) + '%') : '0 天';
    }

    function computeFindings(data) {
      var rows = [];
      for (var key in data) {
        if (!data.hasOwnProperty(key)) continue;
        var rec = data[key] || {};
        rows.push({
          date: key,
          mood: rec.mood || 0,
          body: rec.body || [],
          factors: rec.factors || null,
          weather: rec.weather || null
        });
      }
      rows.sort(function (a, b) { return a.date < b.date ? -1 : 1; });

      var out = [];
      for (var i = 0; i < FACTORS.length; i++) {
        var f = FACTORS[i];
        var wN = 0, wMoodSum = 0, oN = 0, oMoodSum = 0;
        var wSym = { head: 0, stomach: 0, skin: 0, sleep: 0 };
        var oSym = { head: 0, stomach: 0, skin: 0, sleep: 0 };

        for (var r = 0; r < rows.length; r++) {
          var row = rows[r];
          // 这条记录对这个因子「不知道」就不计入，别当成「没有」
          var known = f.kind === 'weather' ? !!row.weather : !!row.factors;
          if (!known) continue;
          if (f.kind === 'weather' && (row.weather.humidity === null && f.id === 'humid')) continue;

          var isOn = false;
          try { isOn = !!f.on(row); } catch (e) { continue; }

          if (isOn) {
            wN++;
            if (row.mood) { wMoodSum += row.mood; }
            for (var s1 in wSym) { if (row.body.indexOf(s1) >= 0) wSym[s1]++; }
          } else {
            oN++;
            if (row.mood) { oMoodSum += row.mood; }
            for (var s2 in oSym) { if (row.body.indexOf(s2) >= 0) oSym[s2]++; }
          }
        }

        var conf = confidenceOf(wN, oN);
        if (!conf) continue;

        // 1) 症状对比：有该因子时出现得更频繁
        for (var s in SYMPTOMS) {
          if (!SYMPTOMS.hasOwnProperty(s)) continue;
          // 「没睡好」这个症状和「没睡好」这个因子是同一件事，别自己跟自己比
          if (s === 'sleep' && f.id === 'bad_sleep') continue;

          var pw = wSym[s] / wN;
          var po = oSym[s] / oN;
          var effect = pw - po;
          if (effect < 0.25) continue;               // 差异太小不写，免得像凑数

          out.push({
            score: effect * conf.weight,
            kind: 'symptom',
            icon: f.id,
            title: f.name + '，' + SYMPTOMS[s].label + '更常出现',
            cmp: {
              aVal: pctText(wSym[s], wN),
              bVal: pctText(oSym[s], oN)
            },
            conf: conf,
            note: '这只说明同时出现，不是原因。样本 ' + (wN + oN) + ' 天。',
            key: SYMPTOMS[s].key
          });
        }

        // 2) 心情对比：有该因子时平均分更低（或更高，比如运动）
        var moodW = wMoodSum / wN;
        var moodO = oMoodSum / oN;
        var moodGap = moodO - moodW;
        if (Math.abs(moodGap) >= 0.6) {
          out.push({
            score: Math.abs(moodGap) * conf.weight,
            kind: 'mood',
            icon: f.id,
            title: f.name + (moodGap > 0 ? '，心情平均低 ' + moodGap.toFixed(1) + ' 分' : '，心情平均高 ' + Math.abs(moodGap).toFixed(1) + ' 分'),
            cmp: {
              aVal: '平均 ' + moodW.toFixed(1) + ' 分',
              aSub: wN + ' 天',
              bVal: '平均 ' + moodO.toFixed(1) + ' 分',
              bSub: oN + ' 天'
            },
            conf: conf,
            note: '心情是 1–5 分的自评，差 0.6 分以上才写出来。',
            key: 'do'
          });
        }
      }

      out.sort(function (a, b) { return b.score - a.score; });

      // 最多四条，并且「心情」类最多两条 —— 否则前三条全是心情，
      // 症状那半边（比如闷湿天更容易头沉）永远冒不出来。
      var picked = [];
      var moodCount = 0;
      for (var p = 0; p < out.length && picked.length < 4; p++) {
        if (out[p].kind === 'mood') {
          if (moodCount >= 2) continue;
          moodCount++;
        }
        picked.push(out[p]);
      }
      return picked;
    }

    var findings = computeFindings(records);
    var host2 = document.querySelector('section[aria-labelledby="findings-title"]');
    if (host2) {
      var h2 = host2.querySelector('h2');
      // 先把那句统一说明拿在手上：下面清空区块会把它一起摘掉，得再挂回去
      var lede = document.getElementById('findings-lede');
      host2.innerHTML = '';
      if (h2) host2.appendChild(h2);
      // 解释只写一遍，而且只在真的有发现时才出现
      if (lede) {
        host2.appendChild(lede);
        lede.hidden = findings.length === 0;
      }

      for (var f = 0; f < findings.length; f++) {
        var one = findings[f];
        var fArticle = make('article');
        fArticle.className = 'finding';

        var head = make('p', '', 'finding-head');
        head.appendChild(make('h3', one.title));
        head.appendChild(make('span', one.conf.label, 'conf conf-' + one.conf.level));
        fArticle.appendChild(head);

        // 「有该因子」和「没有」并排两列，数字用等宽：比拿全角空格对齐靠谱
        var cmp = make('div', '', 'finding-cmp');
        var colA = make('div', '', 'cmp-col cmp-with');
        var colB = make('div', '', 'cmp-col cmp-without');
        colA.appendChild(make('span', '有', 'cmp-key'));
        var aVal = make('strong', one.cmp.aVal, 'cmp-val');
        if (one.cmp.aSub) aVal.appendChild(make('small', ' ' + one.cmp.aSub));
        colA.appendChild(aVal);
        colB.appendChild(make('span', '没有', 'cmp-key'));
        var bVal = make('strong', one.cmp.bVal, 'cmp-val');
        if (one.cmp.bSub) bVal.appendChild(make('small', ' ' + one.cmp.bSub));
        colB.appendChild(bVal);
        cmp.appendChild(colA);
        cmp.appendChild(colB);
        fArticle.appendChild(cmp);


        var link = make('p');
        var a2 = make('a', '看看这条的依据');
        a2.href = 'card.html?key=' + one.key;
        link.appendChild(a2);
        fArticle.appendChild(link);
        host2.appendChild(fArticle);
      }

      if (!findings.length) {
        host2.appendChild(emptyBox('还比不出什么。多记几天，并且顺手勾一下「今天这些有几条」，才能看出「有这个条件时是不是更常出现」。'));
      }
    }

    /* ---------- 照做之后：把「建议 → 行动 → 结果」这一段接上 ----------
       首页每条建议下面都有「照做了 / 没照做」，但那个答案一直躺着没被用过。
       这一块回答一个更硬的问题：按建议做了的那几天，和没做的日子，心情一样吗？
       写法和「发现」一样：两组对比、标出样本天数、只写同时出现，不是原因。 */
    (function paintOutcome() {
      var host = document.getElementById('outcome-list');
      if (!host) return;
      host.innerHTML = '';

      var lede = document.getElementById('outcome-lede');
      var GROUPS = [{ k: 'wear', name: '穿' }, { k: 'eat', name: '吃' }, { k: 'do', name: '做' }];
      var answers = 0, doneCount = 0;
      var rows = [];

      for (var i = 0; i < GROUPS.length; i++) {
        var g = GROUPS[i];
        var doneMood = [], skipMood = [];
        for (var date in feedbackAll) {
          if (!feedbackAll.hasOwnProperty(date)) continue;
          var v = (feedbackAll[date] || {})[g.k];
          if (!v) continue;
          answers++;
          if (v === 'done') doneCount++;
          // 只比「那天记了心情」的日子：没记的日子没有结果可比
          var rec = records[date];
          if (!rec || !rec.mood) continue;
          if (v === 'done') doneMood.push(rec.mood);
          else skipMood.push(rec.mood);
        }
        if (doneMood.length + skipMood.length > 0) {
          rows.push({ name: g.name, done: doneMood, skip: skipMood });
        }
      }

      if (!rows.length) {
        host.appendChild(emptyBox('还没点过「照做了 / 没照做」。在首页每条建议下面点一次，' +
          '这里就能看出照做的那几天和没做的日子有什么不一样。'));
        if (lede) lede.hidden = true;
        return;
      }

      if (lede) {
        lede.hidden = false;
        lede.textContent = '你一共给建议表过 ' + answers + ' 次态，其中照做 ' + doneCount +
          ' 次。下面把「照做了的日子」和「没照做的日子」并排放在一起。';
      }

      function mean(arr) {
        var sum = 0;
        for (var j = 0; j < arr.length; j++) sum += arr[j];
        return arr.length ? sum / arr.length : 0;
      }

      for (var r = 0; r < rows.length; r++) {
        var row = rows[r];
        var nA = row.done.length, nB = row.skip.length;
        var art = make('article');

        var title;
        // 两组各 2 天以上才敢说差多少；否则只报天数，别拿 1 天当结论
        if (nA >= 2 && nB >= 2) {
          var gap = mean(row.done) - mean(row.skip);
          title = '照做「' + row.name + '」的日子，心情' +
            (Math.abs(gap) < 0.2 ? '和没做的差不多'
              : '平均' + (gap > 0 ? '高 ' : '低 ') + Math.abs(gap).toFixed(1) + ' 分');
        } else {
          title = '「' + row.name + '」：照做的日子还太少，先比不出来';
        }

        var head = make('p', '', 'finding-head');
        head.appendChild(make('h3', title));
        art.appendChild(head);

        // 两列：照做了 / 没照做。和「发现」用的是同一套样式，读法也一样
        var cmp = make('div', '', 'finding-cmp');
        var colA = make('div', '', 'cmp-col cmp-with');
        colA.appendChild(make('span', '照做了', 'cmp-key'));
        var valA = make('strong', nA ? '平均 ' + mean(row.done).toFixed(1) + ' 分' : '—', 'cmp-val');
        valA.appendChild(make('small', ' ' + nA + ' 天'));
        colA.appendChild(valA);
        cmp.appendChild(colA);

        var colB = make('div', '', 'cmp-col cmp-without');
        colB.appendChild(make('span', '没照做', 'cmp-key'));
        var valB = make('strong', nB ? '平均 ' + mean(row.skip).toFixed(1) + ' 分' : '—', 'cmp-val');
        valB.appendChild(make('small', ' ' + nB + ' 天'));
        colB.appendChild(valB);
        cmp.appendChild(colB);
        art.appendChild(cmp);

        // 样本太少就别下结论，直接说还差多少
        var note;
        if (nA < 2 || nB < 2) {
          note = '两边的日子都太少（各 2 天以上才敢比），先当个参考。';
        } else if (Math.abs(mean(row.done) - mean(row.skip)) < 0.2) {
          note = '两边差得不多。只说明同时出现，不是「照做让心情变好」的证据。';
        } else {
          note = '只说明照做和心情同时出现，不是原因——也可能本来心情好的日子更容易照做。';
        }
        art.appendChild(make('p', note, 'outcome-note'));

        host.appendChild(art);
      }
    })();

    /* ---------- 最近 14 天：心情 × 湿度，一张内联 SVG ----------
       不引图表库：14 个点，手画几十行比引 ECharts 便宜得多。
       加了三条参考线（心情 1/3/5）、底部日期刻度和「那一天没记」的灰格。 */
    (function paintTrend() {
      var host = document.getElementById('trend-chart');
      if (!host) return;

      var days = [];
      var now = new Date();
      for (var i = 13; i >= 0; i--) {
        var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        var key = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
        days.push({ key: key, d: d, rec: records[key] || null });
      }

      // 14 天里一天都没记：别画 14 根灰柱子糊弄人，那看着像数据。
      // 直接说清楚这里以后会长出什么，图例也一起收掉。
      var anyRecord = false;
      for (var a = 0; a < days.length; a++) { if (days[a].rec) { anyRecord = true; break; } }
      var legend = document.querySelector('.trend-legend');
      if (!anyRecord) {
        host.innerHTML = '<p class="chart-empty">最近 14 天还没有记录。' +
          '记几天之后，这里会把心情和湿度画在一起，看得见哪几天不一样。</p>';
        if (legend) legend.hidden = true;
        return;
      }
      if (legend) legend.hidden = false;

      var W = 300, H = 92, LABEL_H = 18, padL = 3, padR = 3;
      var slot = (W - padL - padR) / days.length;
      var barW = slot - 2;
      var svg = ['<svg viewBox="0 0 ' + W + ' ' + (H + LABEL_H) +
        '" role="img" aria-label="最近 14 天的心情和湿度对比：柱子是湿度，折线是心情分">'];

      // 参考线：心情 1 / 3 / 5 分的位置，让折线看得出高低
      for (var g = 1; g <= 5; g += 2) {
        var gy = H - 6 - (g / 5) * (H - 16);
        svg.push('<line class="th-grid" x1="' + padL + '" y1="' + gy.toFixed(1) +
          '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) + '"/>');
      }

      for (var b = 0; b < days.length; b++) {
        var rec = days[b].rec;
        var x = padL + b * slot;
        var hum = (rec && rec.weather && typeof rec.weather.humidity === 'number')
          ? rec.weather.humidity : null;
        if (hum === null) {
          svg.push('<rect x="' + x.toFixed(1) + '" y="0" width="' + barW.toFixed(1) +
            '" height="' + H + '" class="th-none"/>');
          continue;
        }
        var hh = Math.max(3, Math.min(100, hum) / 100 * (H - 4));
        svg.push('<rect x="' + x.toFixed(1) + '" y="' + (H - hh).toFixed(1) +
          '" width="' + barW.toFixed(1) + '" height="' + hh.toFixed(1) +
          '" rx="1.5" class="th-bar"/>');
      }

      var pts = [];
      for (var m = 0; m < days.length; m++) {
        var r2 = days[m].rec;
        if (!r2 || !r2.mood) continue;
        pts.push([
          padL + m * slot + barW / 2,
          H - 6 - (r2.mood / 5) * (H - 16)
        ]);
      }
      if (pts.length > 1) {
        var poly = [];
        for (var p1 = 0; p1 < pts.length; p1++) {
          poly.push(pts[p1][0].toFixed(1) + ',' + pts[p1][1].toFixed(1));
        }
        svg.push('<polyline class="th-line" points="' + poly.join(' ') + '"/>');
      }
      for (var p2 = 0; p2 < pts.length; p2++) {
        svg.push('<circle class="th-dot" cx="' + pts[p2][0].toFixed(1) +
          '" cy="' + pts[p2][1].toFixed(1) + '" r="2.4"/>');
      }

      // 底部日期刻度：只标第一、中间、最后一天，标多了会糊成一片
      var ticks = [0, Math.floor(days.length / 2), days.length - 1];
      for (var t = 0; t < ticks.length; t++) {
        var idx = ticks[t];
        var dd = days[idx].d;
        var anchor = t === 0 ? 'start' : (t === ticks.length - 1 ? 'end' : 'middle');
        var tx = padL + idx * slot + barW / 2;
        if (t === 0) tx = padL;
        if (t === ticks.length - 1) tx = W - padR;
        svg.push('<text class="th-lab" x="' + tx.toFixed(1) + '" y="' + (H + 13) +
          '" text-anchor="' + anchor + '">' + (dd.getMonth() + 1) + '/' + dd.getDate() + '</text>');
      }

      svg.push('</svg>');
      host.innerHTML = svg.join('');
    })();

    /* ---------- 备份：导出 / 导入 ----------
       localStorage 清缓存就没了，导出成一个 JSON 文件是唯一的安全网；
       换设备、换浏览器也能导回来。 */
    (function dataTools() {
      var exportBtn = document.getElementById('export-data');
      var importInput = document.getElementById('import-data');
      var tip = document.getElementById('data-tip');
      if (!exportBtn || !importInput) return;

      var KEYS = [KEY, FEEDBACK_KEY, PROFILE_KEY, SETTINGS_KEY,
        'jryi.advice.pick', 'jryi.vote', 'jryi.theme', 'jryi.places'];

      exportBtn.addEventListener('click', function () {
        var pack = { app: '今日宜', version: 1, exportedAt: new Date().toISOString(), data: {} };
        for (var i = 0; i < KEYS.length; i++) {
          try {
            var raw = localStorage.getItem(KEYS[i]);
            if (raw !== null) pack.data[KEYS[i]] = JSON.parse(raw);
          } catch (e) { /* 坏数据跳过，别让导出失败 */ }
        }

        var blob = new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'jinriyi-' + todayKey() + '.json';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 2000);

        if (tip) tip.textContent = '导出了 ' + Object.keys(pack.data).length + ' 项数据，文件应该在下载文件夹里。';
      });

      importInput.addEventListener('change', function () {
        var file = importInput.files && importInput.files[0];
        if (!file) return;

        var reader = new FileReader();
        reader.onload = function () {
          var pack = null;
          try { pack = JSON.parse(String(reader.result)); } catch (e) { pack = null; }
          if (!pack || !pack.data) {
            if (tip) tip.textContent = '这个文件读不出记录，确认是不是本应用导出的。';
            return;
          }
          if (!window.confirm('导入会覆盖这台设备上现有的记录，继续吗？')) return;
          for (var k in pack.data) {
            if (!pack.data.hasOwnProperty(k)) continue;
            try { localStorage.setItem(k, JSON.stringify(pack.data[k])); } catch (e) { /* 满了就算了 */ }
          }
          location.reload();
        };
        reader.readAsText(file);
      });
    })();
  }

  /* ---------- 个人档案：打开时回填，提交时保存 ---------- */

  if (page === 'profile') {
    var pForm = document.querySelector('form');

    if (pForm) {
      // 档案字段：两个下拉 + 七个胶囊。加一题只需要改这两个数组，不用在两处各写一遍。
      var SELECT_FIELDS = ['cold', 'sleep'];
      var RADIO_FIELDS = ['commute', 'live', 'stomach', 'diet', 'exercise', 'skin', 'sun'];

      // 打开页面：把上次存的选择填回表单
      var savedProfile = readJSON(PROFILE_KEY);
      for (var s = 0; s < SELECT_FIELDS.length; s++) {
        var selEl = pForm.querySelector('select[name="' + SELECT_FIELDS[s] + '"]');
        if (selEl && savedProfile[SELECT_FIELDS[s]]) selEl.value = savedProfile[SELECT_FIELDS[s]];
      }
      for (var r = 0; r < RADIO_FIELDS.length; r++) {
        var stored = savedProfile[RADIO_FIELDS[r]];
        if (!stored) continue;
        var radioEl = pForm.querySelector('input[name="' + RADIO_FIELDS[r] + '"][value="' + stored + '"]');
        if (radioEl) radioEl.checked = true;
      }

      pForm.addEventListener('submit', function (event) {
        event.preventDefault();
        var saved = {};
        for (var i = 0; i < SELECT_FIELDS.length; i++) {
          var si = pForm.querySelector('select[name="' + SELECT_FIELDS[i] + '"]');
          saved[SELECT_FIELDS[i]] = si ? si.value : '';
        }
        for (var j = 0; j < RADIO_FIELDS.length; j++) {
          saved[RADIO_FIELDS[j]] = checkedValue(pForm, RADIO_FIELDS[j]);
        }
        writeJSON(PROFILE_KEY, saved);
        getTip(pForm).textContent = '已保存，刷新页面也不会丢。';
      });
    }
  }

  /* ---------- 设置：位置 / 区县联动 / 用过的位置 ---------- */

  if (page === 'settings') {
    var sForm = document.querySelector('form');
    var PLACE_KEY = 'jryi.places';        // 用过的位置，最多留 10 条
    var PLACE_MAX = 10;

    if (sForm) {
      var cityInput = sForm.querySelector('#city');
      var districtSelect = sForm.querySelector('#district');
      var districtText = sForm.querySelector('#district-text');
      var savedSettings = readJSON(SETTINGS_KEY);

      // 外观：页面顶部那段脚本已经把 data-theme 写上去了，这里只是把选项回填到表单
      (function paintTheme() {
        var saved = 'auto';
        try { saved = localStorage.getItem('jryi.theme') || 'auto'; } catch (e) {}
        var chip = sForm.querySelector('input[name="theme"][value="' + saved + '"]');
        if (chip) chip.checked = true;
      })();

      // 城市 → 区县表。data/regions.js 里没有这个城市（比如国外），就退回手打
      function districtsOf(city) {
        var table = window.JRYI_REGIONS || {};
        if (!city) return null;
        var name = city.trim();
        if (table[name]) return table[name];
        var short = name.replace(/(市|地区|盟|自治州|特别行政区)$/, '');
        if (table[short]) return table[short];
        // 用户可能只打了前两个字，比如「开封」对「开封市」；反过来也试一次
        for (var k in table) {
          if (table.hasOwnProperty(k) && (k.indexOf(name) === 0 || name.indexOf(k) === 0)) return table[k];
        }
        return null;
      }

      // 按城市重画区县下拉；keep 是当前要选中的那个
      function fillDistricts(keep) {
        var list = districtsOf(cityInput.value);
        var useSelect = !!(list && list.length);

        districtSelect.hidden = !useSelect;
        districtText.hidden = useSelect;

        if (!useSelect) {
          districtText.value = keep || '';
          return;
        }

        districtSelect.innerHTML = '';
        districtSelect.appendChild(make('option', '不填（只看城市）', ''));
        districtSelect.firstChild.value = '';

        for (var i = 0; i < list.length; i++) {
          var opt = make('option', list[i], '');
          opt.value = list[i];
          districtSelect.appendChild(opt);
        }

        // 上次存的值可能不在列表里（比如用户手打过「顺河区」，表里叫「顺河回族区」）：
        // 补一个选项，别让保存过的值凭空消失
        if (keep) {
          var exists = false;
          for (var j = 0; j < districtSelect.options.length; j++) {
            if (districtSelect.options[j].value === keep) exists = true;
          }
          if (!exists) {
            var extra = make('option', keep, '');
            extra.value = keep;
            districtSelect.appendChild(extra);
          }
          districtSelect.value = keep;
        }
      }

      function currentDistrict() {
        return districtSelect.hidden ? districtText.value.trim() : districtSelect.value;
      }

      // 用过的位置：去重、最近的排最前、最多 10 条
      function readPlaces() {
        var arr = readJSON(PLACE_KEY).list;
        return Array.isArray(arr) ? arr : [];
      }

      function rememberPlace(city, district) {
        if (!city) return;
        var list = readPlaces().filter(function (p) {
          return !(p.city === city && (p.district || '') === (district || ''));
        });
        list.unshift({ city: city, district: district || '' });
        writeJSON(PLACE_KEY, { list: list.slice(0, PLACE_MAX) });
        paintPlaces();
      }

      function paintPlaces() {
        var box = document.getElementById('place-history');
        var host = document.getElementById('place-history-list');
        if (!box || !host) return;

        var list = readPlaces().slice(0, PLACE_MAX);   // 渲染时也截一刀，别让旧数据撑破 10 条
        box.hidden = list.length === 0;
        host.innerHTML = '';

        for (var i = 0; i < list.length; i++) {
          (function (place) {
            var chip = make('button', place.city + (place.district ? ' · ' + place.district : ''), 'place-chip');
            chip.type = 'button';
            chip.addEventListener('click', function () {
              cityInput.value = place.city;
              fillDistricts(place.district);
            });
            host.appendChild(chip);
          })(list[i]);
        }
      }

      // 打开页面：回填上次的设置
      if (savedSettings.city) cityInput.value = savedSettings.city;
      fillDistricts('district' in savedSettings ? savedSettings.district : (savedSettings.city ? '' : ''));
      if (savedSettings.time) sForm.querySelector('input[name="time"]').value = savedSettings.time;
      if (savedSettings.way) {
        var wayRadio = sForm.querySelector('input[name="way"][value="' + savedSettings.way + '"]');
        if (wayRadio) wayRadio.checked = true;
      }
      paintPlaces();

      // 这次保存是不是要用定位坐标：点了「用当前位置」就置 true，手动改城市就置回 false
      var useCoords = !!savedSettings.useCoords;
      var savedLat = savedSettings.lat;
      var savedLon = savedSettings.lon;

      // 城市一改，区县选项立刻跟着换；同时说明「以城市为准」
      function onCityEdited() {
        fillDistricts('');
        useCoords = false;
      }
      cityInput.addEventListener('input', onCityEdited);
      cityInput.addEventListener('change', onCityEdited);

      // 「用当前位置」：拿到经纬度就存下来，首页直接按坐标查天气，
      // 不必再把城市名打对（城市名只用来显示）
      var locateBtn = sForm.querySelector('#locate');
      if (locateBtn && 'geolocation' in navigator) {
        locateBtn.addEventListener('click', function () {
          var tip = getTip(sForm);
          tip.textContent = '正在请求位置权限…';
          locateBtn.disabled = true;
          navigator.geolocation.getCurrentPosition(
            function (pos) {
              resolvePlace(pos).then(function (r) {
                savedLat = r.lat;
                savedLon = r.lon;
                useCoords = true;
                if (r.place) {
                  // 回填城市，区县选项跟着城市重画一遍，再尽量把区县也选上
                  if (r.place.city) cityInput.value = r.place.city;
                  fillDistricts(r.place.district || '');
                  tip.textContent = '已定位到：' + placeLabel(r.place) +
                    '。点保存后生效，不对就在上面改。';
                } else {
                  tip.textContent = '拿到坐标了，但没查到地名。点保存后仍按这个坐标查天气。';
                }
                locateBtn.disabled = false;
              });
            },
            function () {
              locateBtn.disabled = false;
              tip.textContent = '没拿到位置（可能拒绝了授权，或浏览器不支持），直接手填城市名吧。';
            }
          );
        });
      }

      sForm.addEventListener('submit', function (event) {
        event.preventDefault();
        var saved = {
          city: cityInput.value.trim(),
          district: currentDistrict(),
          time: sForm.querySelector('input[name="time"]').value,
          way: checkedValue(sForm, 'way')
        };
        if (useCoords && typeof savedLat === 'number' && typeof savedLon === 'number') {
          saved.lat = savedLat;
          saved.lon = savedLon;
          saved.useCoords = true;
        }
        writeJSON(SETTINGS_KEY, saved);
        rememberPlace(saved.city, saved.district);

        // 外观：存一份到独立的键（页面顶部脚本读的就是它），变了就刷新一次让整站换色
        var themeBefore = 'auto';
        try { themeBefore = localStorage.getItem('jryi.theme') || 'auto'; } catch (e) {}
        var themeNow = checkedValue(sForm, 'theme') || 'auto';
        if (themeNow !== themeBefore) {
          try { localStorage.setItem('jryi.theme', themeNow); } catch (e) {}
          location.reload();
          return;
        }

        // 选了「浏览器通知」就顺便问一次权限；用户拒绝也不影响页面里的那条提醒
        if (saved.way === 'push' && 'Notification' in window && Notification.permission === 'default') {
          try { Notification.requestPermission(); } catch (e) { /* 老浏览器忽略 */ }
        }

        getTip(sForm).textContent = saved.useCoords
          ? '已保存。首页会按你的定位查天气。'
          : (saved.city
            ? '已保存。回首页看看天气标题变了没有。'
            : '已保存。城市还是空的，首页会先用默认城市。');
      });

      /* ---------- 安装到主屏幕 ----------
         Chrome / Edge 会发 beforeinstallprompt，我们把它存下来，
         等用户点「安装到主屏幕」再弹系统那个安装框。
         Safari 不支持这一套，页面上已经写了手动两步，所以按钮就保持隐藏。 */
      var installBtn = document.getElementById('install-btn');
      var installHint = document.getElementById('install-hint');
      var deferredPrompt = null;

      // 已经是「从桌面打开」的状态，就别再劝装一次
      var standalone = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;

      window.addEventListener('beforeinstallprompt', function (event) {
        event.preventDefault();
        deferredPrompt = event;
        if (installBtn) installBtn.hidden = false;
        if (installHint) installHint.hidden = true;   // 有原生按钮就不用再教手动步骤
      });

      if (installBtn) {
        if (standalone) installBtn.hidden = true;
        installBtn.addEventListener('click', function () {
          if (!deferredPrompt) return;
          deferredPrompt.prompt();
          deferredPrompt = null;
          installBtn.hidden = true;
          if (installHint) installHint.hidden = false;
        });
      }

      window.addEventListener('appinstalled', function () {
        if (installBtn) installBtn.hidden = true;
        getTip(sForm).textContent = '已经装到桌面了，从主屏幕点开就是全屏的。';
      });
    }
  }
})();

