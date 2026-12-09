/* mock.js —— 没打过卡时用的示例数据（12 天）。
   故意让天气和症状之间有关系，好让「我的记录」里的「发现」有东西可比：
   闷湿 / 下雨的日子勾了头沉、皮肤出油；晴天 + 运动的日子心情偏高。
   真实打卡之后，这份就不再使用（render.js 里判断 localStorage 有没有记录）。

   每条记录的结构（和真实打卡一致）：
     mood     1–5
     body     勾了的身体反应：head / stomach / skin / sleep
     factors  当天勾的因子：bad_sleep / out_long / exercise / caffeine / ac
     weather  打卡那一刻的天气快照：sky / temp / feel / humidity / rain
     note     备注 */

window.JRYI_MOCK = {
  checkins: {
    '2026-11-25': { mood: 3, body: [], factors: ['ac'], note: '',
      weather: { sky: 'overcast', temp: 16, feel: 16, humidity: 72, rain: false } },
    '2026-11-26': { mood: 4, body: [], factors: ['exercise'], note: '',
      weather: { sky: 'sunny', temp: 19, feel: 18, humidity: 48, rain: false } },
    '2026-11-27': { mood: 2, body: ['head', 'skin'], factors: ['bad_sleep', 'ac'], note: '连着几天阴天，人也蔫',
      weather: { sky: 'overcast', temp: 15, feel: 15, humidity: 88, rain: false } },
    '2026-11-28': { mood: 2, body: ['head', 'skin'], factors: ['ac'], note: '',
      weather: { sky: 'rain', temp: 13, feel: 11, humidity: 91, rain: true } },
    '2026-11-29': { mood: 3, body: ['stomach'], factors: ['caffeine'], note: '',
      weather: { sky: 'rain', temp: 12, feel: 10, humidity: 86, rain: true } },
    '2026-11-30': { mood: 2, body: ['head', 'skin'], factors: ['bad_sleep'], note: '',
      weather: { sky: 'overcast', temp: 14, feel: 13, humidity: 84, rain: false } },
    '2026-12-01': { mood: 4, body: [], factors: ['exercise', 'out_long'], note: '',
      weather: { sky: 'sunny', temp: 18, feel: 18, humidity: 42, rain: false } },
    '2026-12-02': { mood: 4, body: ['head'], factors: ['bad_sleep'], note: '',
      weather: { sky: 'sunny', temp: 20, feel: 19, humidity: 45, rain: false } },
    '2026-12-03': { mood: 1, body: ['head', 'stomach', 'skin'], factors: ['bad_sleep', 'ac', 'caffeine'], note: '下午在教室坐了三个小时',
      weather: { sky: 'rain', temp: 11, feel: 9, humidity: 93, rain: true } },
    '2026-12-04': { mood: 3, body: ['skin'], factors: ['ac'], note: '',
      weather: { sky: 'overcast', temp: 15, feel: 14, humidity: 82, rain: false } },
    '2026-12-05': { mood: 4, body: [], factors: ['exercise'], note: '',
      weather: { sky: 'sunny', temp: 17, feel: 17, humidity: 44, rain: false } },
    '2026-12-06': { mood: 3, body: [], factors: ['out_long'], note: '',
      weather: { sky: 'cloudy', temp: 16, feel: 15, humidity: 62, rain: false } },
    '2026-12-07': { mood: 2, body: ['head', 'skin'], factors: ['bad_sleep', 'ac'], note: '',
      weather: { sky: 'rain', temp: 12, feel: 10, humidity: 89, rain: true } }
  },

  /* 「照做了 / 没照做」的示例答案：日期和上面的记录一一对上。
     故意做出三种情况，好让人一眼看出这块逻辑是怎么判的：
       · 做：照做的日子心情明显高（样本 5 天 vs 8 天）
       · 穿：两边差不多（4 天 vs 5 天），结论就该写「差不多」
       · 吃：只有 1 天照做，样本不够，只报天数不下结论 */
  feedback: {
    '2026-11-25': { wear: 'done', eat: 'skip', do: 'skip' },
    '2026-11-26': { wear: 'skip', eat: 'skip', do: 'done' },
    '2026-11-27': { wear: 'skip', eat: 'skip', do: 'skip' },
    '2026-11-28': { wear: 'skip', eat: 'skip', do: 'skip' },
    '2026-11-29': { wear: '',     eat: '',     do: 'skip' },
    '2026-11-30': { wear: '',     eat: '',     do: 'skip' },
    '2026-12-01': { wear: 'skip', eat: 'done', do: 'done' },
    '2026-12-02': { wear: 'done', eat: '',     do: 'done' },
    '2026-12-03': { wear: '',     eat: '',     do: 'skip' },
    '2026-12-04': { wear: 'done', eat: '',     do: 'skip' },
    '2026-12-05': { wear: 'done', eat: '',     do: 'done' },
    '2026-12-06': { wear: 'skip', eat: '',     do: 'done' },
    '2026-12-07': { wear: '',     eat: '',     do: 'skip' }
  }
};