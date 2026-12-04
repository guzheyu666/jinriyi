/* mock.js —— 假数据。本地还没有真的打卡记录时，就用这批。
   注意：「发现」不是从这里拿的，是 render.js 按打卡记录现算的
   （同一类反应两周内出现 3 次以上才冒一条）。所以这里只需要打卡记录。 */

window.JRYI_MOCK = {
  // 键是日期（YYYY-MM-DD），值是一条打卡记录。
  // 这批数据故意让「头沉、犯困」「没睡好」「出油或皮肤发紧」各出现 3 次以上，
  // 这样没打过卡的人打开「我的记录」，也能看到「发现」长什么样。
  checkins: {
    '2026-11-25': { mood: 3, body: ['skin'], note: '' },
    '2026-11-26': { mood: 4, body: ['skin', 'sleep'], note: '' },
    '2026-11-27': { mood: 2, body: ['sleep', 'skin'], note: '连着几天阴天，人也蔫' },
    '2026-11-28': { mood: 3, body: ['head'], note: '' },
    '2026-11-29': { mood: 2, body: ['head', 'sleep'], note: '' },
    '2026-11-30': { mood: 3, body: ['head'], note: '' },
    '2026-12-01': { mood: 2, body: ['sleep'], note: '' },
    '2026-12-02': { mood: 3, body: [], note: '' },
    '2026-12-03': { mood: 3, body: ['head'], note: '下午在教室坐了三个小时' }
  }
};
