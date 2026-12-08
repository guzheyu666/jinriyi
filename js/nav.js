/* nav.js —— 每个页面都要用的小逻辑：导航高亮 + 返回按钮。
   HTML 里手写的 aria-current 已经去掉了，当前页由这段代码自己算。 */
(function () {
  'use strict';

  // location.pathname 像 /C:/.../今日宜/record.html，取最后一段当本页文件名
  var parts = location.pathname.split('/');
  var file = parts[parts.length - 1] || 'index.html';

  // 1) 导航高亮：指向本页的那一项加 aria-current
  var links = document.querySelectorAll('nav a[href]');
  for (var i = 0; i < links.length; i++) {
    var target = links[i].getAttribute('href').split('#')[0];
    if (target === file) {
      links[i].setAttribute('aria-current', 'page');
    } else {
      links[i].removeAttribute('aria-current');
    }
  }

  // 2) 返回按钮：有历史就退回去，直接打开（没有上一页）就回首页
  var back = document.querySelector('[data-back]');
  if (back) {
    back.addEventListener('click', function (event) {
      if (history.length > 1) {
        event.preventDefault();
        history.back();
      }
    });
  }

  // 3) 在 App 里（<html data-app="1.4">）往页脚补一个版本号。
  // 用途很实际：装完之后一眼就能确认「我装的到底是哪一版」，不用靠感觉。
  var appVersion = document.documentElement.getAttribute('data-app');
  if (appVersion) {
    var footParas = document.querySelectorAll('footer p');
    if (footParas.length) {
      var lastPara = footParas[footParas.length - 1];
      lastPara.textContent = lastPara.textContent + ' · App ' + appVersion;
    }
  }

  // 4) 注册 Service Worker：装到主屏幕之后能全屏打开，断网也能看。
  // 需要 https 或者 localhost；用 file:// 双击打开时 register 会失败，静默跳过就行。
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {
        /* 注册不上不影响页面，只是没有离线能力 */
      });
    });
  }
})();
