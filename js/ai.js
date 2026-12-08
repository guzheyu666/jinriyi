/* js/ai.js —— 读「AI 写好的那三条建议」。
 *
 * 数据从哪来：GitHub Actions 每天 05:00 跑 scripts/generate-advice.mjs，
 * 让模型把「晴/多云/阴/雨/雪 × 大众化/过渡/贴身」这 15 条写好，
 * 存成 data/advice-ai.json 一起提交。前端只读这个静态文件。
 *
 * 为什么不在浏览器里直接调模型：
 *   1. 那样 API key 会出现在 DevTools 里，等于公开；
 *   2. 多数模型接口不开 CORS，浏览器里根本请求不通；
 *   3. 计划书本来的方案就是「每天后台跑一次，用户打开页面读存好的内容」。
 *
 * 拿不到、格式不对、或者当天没有内容，一律返回 null：
 * 首页照旧用 data/advice.js 的模板，页面不会因此空着。
 */
(function () {
  'use strict';

  var loaded = null;      // 缓存 Promise，避免重复请求
  var data = null;        // { generatedAt, model, items }
  var errorText = '';

  function pad(n) {
    return ('0' + n).slice(-2);
  }

  function todayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  // 只认「长度合适、没有医学判断」的文案，和生成脚本里的校验一致
  function usable(text) {
    if (typeof text !== 'string') return false;
    var t = text.trim();
    if (t.length < 12 || t.length > 160) return false;
    if (/诊断|治疗|病情|确诊/.test(t)) return false;
    if (/你应该/.test(t)) return false;
    return true;
  }

  function load() {
    if (loaded) return loaded;

    if (typeof fetch !== 'function') {
      errorText = '这台浏览器不支持 fetch';
      loaded = Promise.resolve(null);
      return loaded;
    }

    loaded = fetch('data/advice-ai.json?t=' + todayKey(), { cache: 'no-cache' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (json) {
        if (!json || !json.items) {
          errorText = '文件里没有 items';
          return null;
        }
        data = json;
        return json;
      })
      .catch(function (e) {
        // 用 file:// 直接打开时这里一定会失败（浏览器不允许读本地 JSON），属于预期情况
        errorText = String(e && e.message ? e.message : e);
        return null;
      });

    return loaded;
  }

  // 当前这份建议的来源说明，给页面上一行小字用
  function info() {
    if (!data) return null;
    return {
      model: data.model || '未知模型',
      generatedAt: data.generatedAt || null,
      count: Object.keys(data.items || {}).length
    };
  }

  // 按「天气 | 阶段」取三条文案。没命中返回 null。
  function pick(sky, stage) {
    if (!data || !data.items) return null;
    var item = data.items[sky + '|' + stage];
    if (!item) return null;

    var out = {};
    var keys = ['wear', 'eat', 'do'];
    for (var i = 0; i < keys.length; i++) {
      if (!usable(item[keys[i]])) return null;   // 有一条不合格就整组不用，别混着来
      out[keys[i]] = item[keys[i]].trim();
    }
    return out;
  }

  window.JRYI_AI = {
    load: load,
    pick: pick,
    info: info,
    error: function () { return errorText; }
  };
})();
