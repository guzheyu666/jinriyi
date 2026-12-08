/* sw.js —— Service Worker
 *
 * 作用只有一个：让「添加到主屏幕」之后，装成 App 的那个图标
 * 断网也能打开、也不会白屏。
 *
 * 策略是「网络优先，失败才用缓存」：
 *   在线时永远拿最新文件，所以你改完代码推上去，刷新就见效，不会被缓存坑；
 *   断网时退回上一次存下来的那一份。
 * 这一点很重要 —— 缓存优先的话，改一次代码要手动清缓存才看得到。
 */

var VERSION = 'jryi-v1';

/* 装的时候就先把六个页面和它们的样式脚本存下来，断网也不会缺文件 */
var SHELL = [
  './',
  'index.html',
  'card.html',
  'checkin.html',
  'record.html',
  'profile.html',
  'settings.html',
  'css/base.css',
  'css/layout.css',
  'css/pages.css',
  'js/nav.js',
  'js/render.js',
  'js/weather-api.js',
  'js/ai.js',
  'js/mock.js',
  'data/advice.js',
  'data/advice-ai.json',
  'data/weather.js',
  'data/cards.js',
  'data/regions.js',
  'img/favicon.svg',
  'img/icon-192.png',
  'img/icon-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(VERSION).then(function (cache) {
      // 单个文件失败（比如某个文件改了名）不该让整个安装失败，所以逐个加
      return Promise.all(SHELL.map(function (url) {
        return cache.add(url).catch(function () { /* 缺一个就缺一个，别拖垮安装 */ });
      }));
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        return k === VERSION ? null : caches.delete(k);
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;

  var url = new URL(req.url);
  // 天气接口、模型接口这些外部请求完全不碰，直接放行
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then(function (res) {
        // 在线：照常返回，同时把最新这份存下来
        var copy = res.clone();
        caches.open(VERSION).then(function (cache) { cache.put(req, copy); });
        return res;
      })
      .catch(function () {
        // 断网：用存过的那份；连这个都没有就退回首页，总之别给白屏
        return caches.match(req).then(function (hit) {
          return hit || caches.match('index.html');
        });
      })
  );
});
