/* mock.js —— 假数据。页面上显示的内容都从这里来，改数据不用改页面。
   先用它顶住：本地还没有真的打卡记录时，就用这批。 */

window.JRYI_MOCK = {
  // 键是日期（YYYY-MM-DD），值是一条打卡记录
  checkins: {
    '2026-12-01': { mood: 2, body: ['sleep'], note: '' },
    '2026-12-02': { mood: 3, body: [], note: '' },
    '2026-12-03': { mood: 3, body: ['head'], note: '下午在教室坐了三个小时' }
  },

  // 「发现」：条件不满足就不该出现，这几条是条件满足的例子
  findings: [
    {
      title: '闷湿天更容易出油',
      detail: '近六次里有四次，湿度超过 85% 的第二天你说脸上油。',
      link: 'card.html'
    },
    {
      title: '连着阴天的时候更困',
      detail: '连续三天没出太阳，你三次都勾了「头沉、犯困」。',
      link: 'card.html'
    }
  ]
};
