/* js/weather-api.js —— 从 Open-Meteo 取真实天气。
   为什么用它：不用注册、不用密钥，浏览器可以直接跨域请求，免费额度对演示完全够。
   所以计划书里那条「密钥不进前端代码、不进仓库」的规矩，在这里根本用不上——前端本来就没有密钥。

   两个坑是实测踩出来的，别改回去：
   1. 地名要按「市」再查一次。查「开封」只会返回四川广元/绵阳两个叫开封的村子，
      真正的开封市要查「开封市」才出得来。所以第一次查不到有像样人口数的，就补一个「市」。
   2. 模型要用中国气象局的。默认模型是欧洲中心那套，同一个时刻开封报 12.8 度，
      手机上是 11 度；换 cma_grapes_global 报 11.7 度，对得上。
      它不给紫外线，所以一次请求里把两个模型都点上：current 用第一个模型的，
      daily 里按模型名分开返回，紫外线下标找 best_match 那个。

   取数分两步：城市名 → 经纬度，经纬度 → 当前天气。
   任何一步失败，就把错误抛回给调用方，页面继续用 data/weather.js 里的模拟数据顶着。 */
(function () {
  'use strict';

  var GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search';
  var FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
  var FIELDS = 'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,wind_direction_10m';
  var TIMEOUT = 6000;        // 6 秒还没回来就当失败，别让页面一直转圈等
  // 查过的城市存起来，下次不用再查一遍（一次要一秒多）。
  // 名字后面带 v2：之前那版把「开封」缓存成了四川一个同名村子，换个键让旧缓存直接作废。
  var GEO_KEY = 'jryi.geo.v2';

  // 天气代码 → 中文。Open-Meteo 用的是 WMO（世界气象组织）那套代码
  var CODE_TEXT = {
    0: '晴', 1: '晴间多云', 2: '多云', 3: '阴',
    45: '雾', 48: '雾凇',
    51: '毛毛雨', 53: '毛毛雨', 55: '毛毛雨',
    56: '冻雨', 57: '冻雨',
    61: '小雨', 63: '中雨', 65: '大雨',
    66: '冻雨', 67: '冻雨',
    71: '小雪', 73: '中雪', 75: '大雪', 77: '雪粒',
    80: '阵雨', 81: '阵雨', 82: '强阵雨',
    85: '阵雪', 86: '阵雪',
    95: '雷阵雨', 96: '雷阵雨伴冰雹', 99: '雷阵雨伴冰雹'
  };

  // 这些代码值得单独标成「特殊天气」，扫一眼就知道今天有情况
  var SPECIAL = {
    45: '雾', 48: '雾凇', 56: '冻雨', 57: '冻雨',
    65: '大雨', 66: '冻雨', 67: '冻雨', 75: '大雪',
    95: '雷阵雨', 96: '雷阵雨伴冰雹', 99: '雷阵雨伴冰雹'
  };

  // 会下东西的代码：用来决定「降水」那一行写什么
  var RAIN_SNOW = {
    51: 1, 53: 1, 55: 1, 56: 1, 57: 1, 61: 1, 63: 1, 65: 1, 66: 1, 67: 1,
    71: 1, 73: 1, 75: 1, 77: 1, 80: 1, 81: 1, 82: 1, 85: 1, 86: 1, 95: 1, 96: 1, 99: 1
  };

  var DIRS = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];

  // fetch 加一个超时：没超时的话，网断了页面会一直等下去
  function getJSON(url) {
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () { reject(new Error('请求超时')); }, TIMEOUT);
      fetch(url)
        .then(function (res) {
          if (!res.ok) throw new Error('接口返回 ' + res.status);
          return res.json();
        })
        .then(function (data) { clearTimeout(timer); resolve(data); })
        .catch(function (err) { clearTimeout(timer); reject(err); });
    });
  }

  /* ---------- 第一步：城市名 → 经纬度 ---------- */

  // 查一个写法，返回人口最多的那个候选（小村子没有人口数，正好用来判断「是不是真城市」）
  function searchOne(name) {
    var url = GEOCODE_URL + '?name=' + encodeURIComponent(name) + '&count=10&language=zh&format=json';
    return getJSON(url).then(function (data) {
      var list = (data && data.results) || [];
      var best = null;
      for (var i = 0; i < list.length; i++) {
        if (!best || (list[i].population || 0) > (best.population || 0)) best = list[i];
      }
      return best;
    }).catch(function () { return null; });   // 这个写法查不到不算致命，继续试下一个写法
  }

  function geocode(city) {
    // 缓存里没有人口数的，一律不信：那种多半是「同名的小村子」，宁可重查一次
    var cached = null;
    try { cached = (JSON.parse(localStorage.getItem(GEO_KEY)) || {})[city]; } catch (e) { cached = null; }
    if (cached && cached.lat && cached.population > 0) return Promise.resolve(cached);

    return searchOne(city).then(function (first) {
      if (first && first.population) return first;   // 有像样人口数，认它
      if (/[市县区镇]$/.test(city)) return first;    // 已经带后缀了，别再拼
      return searchOne(city + '市').then(function (second) {
        return (second && second.population) ? second : first;
      });
    }).then(function (hit) {
      if (!hit) throw new Error('找不到这个城市：' + city);

      var geo = {
        lat: hit.latitude,
        lon: hit.longitude,
        name: hit.name,
        region: hit.admin1,
        population: hit.population || 0
      };
      // 只有确认过是「有人的地方」才写缓存，小村子不写，免得又被当成正确答案
      if (geo.population > 0) {
        try {
          var all = JSON.parse(localStorage.getItem(GEO_KEY)) || {};
          all[city] = geo;
          localStorage.setItem(GEO_KEY, JSON.stringify(all));
        } catch (e) { /* 存不进去也没关系，下次再查一遍 */ }
      }
      return geo;
    });
  }

  /* ---------- 经纬度 → 地名 ----------
     Open-Meteo 只有「城市名 → 坐标」，没有反过来的。定位之后要让人看见
     「我到底在哪」，所以借一个不需要密钥的公开接口。查不到就返回 null，
     坐标照样能查天气，只是界面上写「当前位置」——定不了名不该影响主流程。 */
  var REVERSE_URL = 'https://api.bigdatacloud.net/data/reverse-geocode-client';

  function reverse(lat, lon) {
    var url = REVERSE_URL + '?latitude=' + lat + '&longitude=' + lon + '&localityLanguage=zh';
    return getJSON(url).then(function (d) {
      var city = d.city || d.locality || d.principalSubdivision || '';
      if (!city) return null;

      // 区县：优先从行政区列表里挑「区 / 县 / 旗」，和城市重名的不算
      var district = '';
      var list = (d.localityInfo && d.localityInfo.administrative) || [];
      for (var i = list.length - 1; i >= 0 && !district; i--) {
        var nm = (list[i] && list[i].name) || '';
        if (nm && nm !== city && /[区县旗]$/.test(nm)) district = nm;
      }
      if (!district && d.locality && d.locality !== city) district = d.locality;
      return { city: city, district: district };
    }).catch(function () { return null; });
  }

  /* ---------- 第二步：经纬度 → 当前天气 ---------- */

  function forecastURL(lat, lon, useCma) {
    return FORECAST_URL + '?latitude=' + lat + '&longitude=' + lon +
      '&current=' + FIELDS + '&daily=uv_index_max&timezone=auto&wind_speed_unit=ms' +
      (useCma ? '&models=cma_grapes_global,best_match' : '');
  }

  // 逐小时 + 七天预报 + 昨天，单独问一次。
  // 为什么分成两个请求：中国气象局的模型没有逐小时/逐日数据，一旦把它和当前天气放进同一个请求，
  // 整个 current 会跟着变成 null（实测）。分开问，各拿各的，谁也不会拖累谁。
  // past_days=1 是为了拿到昨天，好算「今天比昨天冷几度」。
  function extrasURL(lat, lon) {
    return FORECAST_URL + '?latitude=' + lat + '&longitude=' + lon +
      '&hourly=temperature_2m,precipitation_probability&forecast_hours=13' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
      '&past_days=1&forecast_days=8' +
      '&timezone=auto&wind_speed_unit=ms';
  }

  function forecast(lat, lon) {
    // 两个请求同时发，别串行等两次
    var now = getJSON(forecastURL(lat, lon, true));
    var extras = getJSON(extrasURL(lat, lon)).catch(function () { return null; });   // 挂了不影响当前天气

    return Promise.all([now, extras]).then(function (both) {
      var data = both[0];
      var extra = both[1] || {};

      var pack = function (raw, model) {
        return { raw: raw, hours: extra.hourly, daily: extra.daily, model: model };
      };

      if (data && data.current && typeof data.current.temperature_2m === 'number') {
        return pack(data, '中国气象局模型');
      }
      // 中国气象局模型没覆盖到这儿（比如查的是国外城市），退回默认模型
      return getJSON(forecastURL(lat, lon, false)).then(function (d) {
        return pack(d, '默认模型');
      });
    });
  }

  /* ---------- 换算：接口给的是原始数字，中文和等级都得自己算 ---------- */

  function beaufort(ms) {   // 风速 m/s → 蒲福风级
    var bounds = [0.3, 1.6, 3.4, 5.5, 8.0, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7];
    for (var i = 0; i < bounds.length; i++) {
      if (ms < bounds[i]) return i;
    }
    return 12;
  }

  function dirText(deg) {   // 风向角度 → 八个方位，0 度是北风
    return DIRS[Math.round(deg / 45) % 8] + '风';
  }

  function uvText(v) {
    if (v === null || v === undefined) return '';
    if (v < 3) return '弱';
    if (v < 6) return '中等';
    if (v < 8) return '强';
    return '很强';
  }

  function uvOf(data) {   // 两个模型的紫外线都返回了，名字带模型后缀，优先取默认模型那份
    var daily = data.daily || {};
    var arr = daily.uv_index_max_best_match || daily.uv_index_max;
    if (!arr || arr[0] === null || arr[0] === undefined) return null;
    return arr[0];
  }

  function humidityExtra(h) {   // 湿度那个「偏干 / 偏湿」就在这里算
    if (h < 40) return '偏干';
    if (h > 65) return '偏湿';
    return '';
  }

  // 一次要两个模型时，逐小时的字段名后面会带模型名，而且中国气象局的逐小时数据常常是空的。
  // 所以按「默认模型优先、跳过整列 null 的」去找一条能用的
  function series(hourly, name) {
    if (!hourly) return null;
    if (hourly[name] && hourly[name][0] !== null) return hourly[name];

    var keys = Object.keys(hourly);
    for (var i = 0; i < keys.length; i++) {
      var arr = hourly[keys[i]];
      if (keys[i].indexOf(name + '_') === 0 && arr && arr[0] !== null) return arr;
    }
    return null;
  }

  // 接下来几小时：从下一个小时开始（当前这一小时已经在大数字里了，别再重复一遍）
  function hoursOf(hourly) {
    var h = hourly || {};
    var times = h.time || [];
    var temps = series(h, 'temperature_2m');
    var rains = series(h, 'precipitation_probability');
    if (!times.length || !temps) return [];

    var out = [];
    for (var i = 1; i < times.length && out.length < 12; i++) {
      if (temps[i] === null || temps[i] === undefined) continue;
      out.push({
        time: (times[i].split('T')[1] || '').slice(0, 5),
        temp: Math.round(temps[i]),
        rain: rains && rains[i] !== null && rains[i] !== undefined ? Math.round(rains[i]) : null
      });
    }
    return out;
  }

  var WEEKDAY = ['日', '一', '二', '三', '四', '五', '六'];

  // 七天预报：接口因为 past_days=1，第 0 个是昨天，从第 1 个（今天）开始取 7 天
  function daysOf(daily) {
    if (!daily || !daily.time) return [];
    var out = [];
    for (var i = 1; i < daily.time.length && out.length < 7; i++) {
      var max = daily.temperature_2m_max ? daily.temperature_2m_max[i] : null;
      var min = daily.temperature_2m_min ? daily.temperature_2m_min[i] : null;
      if (max === null || max === undefined || min === null || min === undefined) continue;

      var d = new Date(daily.time[i] + 'T00:00:00');
      var label = out.length === 0 ? '今天' : (out.length === 1 ? '明天' : '周' + WEEKDAY[d.getDay()]);
      var rain = daily.precipitation_probability_max ? daily.precipitation_probability_max[i] : null;

      out.push({
        label: label,
        text: CODE_TEXT[daily.weather_code ? daily.weather_code[i] : -1] || '—',
        max: Math.round(max),
        min: Math.round(min),
        rain: rain === null || rain === undefined ? null : Math.round(rain)
      });
    }
    return out;
  }

  // 今天比昨天：拿两天的最低温比，说「高了几度 / 低了几度」
  function diffOf(daily) {
    if (!daily || !daily.temperature_2m_max || daily.time.length < 2) return null;
    var y = daily.temperature_2m_max[0];
    var t = daily.temperature_2m_max[1];
    if (y === null || y === undefined || t === null || t === undefined) return null;
    return { diff: Math.round(t - y), todayMax: Math.round(t), yMax: Math.round(y) };
  }

  function timeText(iso) {   // '2026-12-04T13:15' → '今天 13:15'
    if (!iso) return '—';
    var parts = iso.split('T');
    var clock = parts[1] || '';
    var d = new Date();
    var today = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    return (parts[0] === today ? '今天 ' : parts[0] + ' ') + clock;
  }

  // 地理编码返回的是「开封市」，页面上写「开封」更顺；只在显示时去掉这个后缀
  function shortName(name) {
    return (name || '').replace(/[市县]$/, '');
  }

  // 把接口返回的东西拼成和 data/weather.js 一样的形状，render.js 那边就不用区分真假数据
  function build(geo, data, city, district, model, hourly, daily) {
    var cur = data.current;
    var code = cur.weather_code;
    var text = CODE_TEXT[code] || '说不清的天气';
    var uv = uvOf(data);

    // 降水那格只写天气类型：毫米数放到 12px 小字里会换行，反而难读，
    // 下多大已经由天气代码（小雨 / 中雨 / 大雨）说清了
    var rainText = RAIN_SNOW[code] ? text : '没有雨雪';

    return {
      city: shortName(geo.name) || city,
      district: district || '',
      condition: text,
      updatedAt: timeText(cur.time),
      source: model,
      live: true,
      hours: hoursOf(hourly),
      days: daysOf(daily),
      compare: diffOf(daily),
      items: [
        // 城市后面带省份（小字）：全国同名的地方不少，开封这种写法就能一眼看出是河南还是四川
        { name: '城市', value: shortName(geo.name) || city, extra: geo.region || '' },
        { name: '区域', value: district || '' },
        { name: '温度', value: Math.round(cur.temperature_2m) + '°C' },
        { name: '体感', value: Math.round(cur.apparent_temperature) + '°C' },
        { name: '湿度', value: cur.relative_humidity_2m + '%', extra: humidityExtra(cur.relative_humidity_2m) },
        { name: '风', value: dirText(cur.wind_direction_10m) + ' ' + beaufort(cur.wind_speed_10m) + ' 级' },
        { name: '紫外线', value: uvText(uv) },
        { name: '降水', value: rainText },
        { name: '特殊天气', value: SPECIAL[code] || '无', wide: true }
      ]
    };
  }

  window.JRYI_WEATHER_API = {
    // 经纬度 → { city, district }，查不到给 null
    reverse: reverse,

    load: function (opts) {
      var city = ((opts && opts.city) || '').trim();
      var district = ((opts && opts.district) || '').trim();
      var lat = opts && opts.lat;
      var lon = opts && opts.lon;

      // 有定位坐标就直接用坐标查，省掉「城市名 → 经纬度」这一步，也不用把城市名打对
      if (typeof lat === 'number' && typeof lon === 'number') {
        return forecast(lat, lon).then(function (res) {
          var geo = { lat: lat, lon: lon, name: city || '当前位置', region: '' };
          return build(geo, res.raw, city || '当前位置', district, res.model, res.hours, res.daily);
        });
      }

      city = city || '杭州';
      return geocode(city).then(function (geo) {
        return forecast(geo.lat, geo.lon).then(function (res) {
          return build(geo, res.raw, city, district, res.model, res.hours, res.daily);
        });
      });
    }
  };
})();
