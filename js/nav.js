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
})();
