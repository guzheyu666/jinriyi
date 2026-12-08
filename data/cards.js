/* data/cards.js —— 三条建议各自的知识卡。
   键名和 data/advice.js 里的 key 对上：wear / eat / do。
   一条建议点「为什么」时，地址上会带 ?key=wear，card.html 就按这个键来取内容。
   source 写成 null 表示「没找到可靠来源」——按计划书的规矩，宁可空着，也不硬凑。

   文案里的 {temp}、{wind}、{humidity}、{profile} 由 render.js 替换：
   天气三个值取首页缓存的那份真实天气，{profile} 取用户档案。写死数字会和天气卡打架。 */

window.JRYI_CARDS = {
  wear: {
    title: '今天适合穿什么',
    basis: '{weatherText}{profileText}这次给的不是卫衣，是长袖加一件带帽子的外套。',
    source: {
      title: '《气象生活指数·穿衣指数》，中国气象局',
      domain: 'cma.gov.cn',
      url: 'https://www.cma.gov.cn/',        // 证书里只给到站点首页：不编具体文章链接，点得开、也对得上
      fetched: '2026 年 11 月 25 日'
    },
    other: '如果你今天格外觉得冷，也可能只是没吃早饭、或者昨晚没睡够，不一定全是天气。这一条只是可能性，不是结论。'
  },

  eat: {
    title: '今天适合吃什么',
    basis: '{humidityText}这种天气里肠胃比平时容易发沉。午饭吃热的（汤、粥、热菜），别拿冰奶茶当正餐，是这类天气里最稳的一条。',
    source: {
      title: '《中国居民膳食指南（2022）》· 饮食与消化，中国营养学会',
      domain: 'cnsoc.org',
      url: 'https://www.cnsoc.org/',         // 同上：只给站点首页，不假造文献页地址
      fetched: '2026 年 11 月 25 日'
    },
    other: '也可能只是你这几天睡得少、或者早饭没吃，跟天气没什么关系。湿气重会不会影响肠胃，人和人差别挺大，你可以在打卡里记几天看看。'
  },

  do: {
    title: '今天适合做什么',
    basis: '日照少的日子人容易发困、注意力散。把连着要跑的两个地方拆开、中间留半小时坐下，比硬撑着跑完更省力。',
    // 这一条故意留空：演示「查不到就写查不到」的样子
    source: null,
    other: '这条依据其实比较弱：犯困也可能只是昨晚没睡够，跟天气不一定有关系。找不到可靠来源的时候宁可这么写着，也不硬凑一个说法。'
  }
};
