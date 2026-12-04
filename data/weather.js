/* data/weather.js —— 天气假数据。
   首页的天气概况只从这里读。接真实接口后：city/district 来自定位逆地理编码，
   condition 和各数值来自天气接口，updatedAt 是接口数据的更新时间。

   items 里每一项就是天气卡上的一格：
   - name / value：标签和值
   - extra：跟在值后面的小注，比如湿度显示成「87% 偏湿」
   - wide：这一项独占一整行，标签和值都铺满
   第二列（区域）和第二类（特殊天气 · 无）这两行里，值也可以换成别的说法试试样式。 */
window.JRYI_WEATHER = {
  city: '杭州',
  district: '西湖区',
  condition: '阴天',
  updatedAt: '今天 07:30',
  items: [
    { name: '城市', value: '杭州' },
    { name: '区域', value: '西湖区' },
    { name: '温度', value: '12°C' },
    { name: '体感', value: '10°C' },
    // 偏干/偏湿这条现在写在数据里；接真接口后改成按湿度数值算：低于 40% 偏干、高于 65% 偏湿
    { name: '湿度', value: '87%', extra: '偏湿' },
    { name: '风', value: '东北风 4 级' },
    { name: '紫外线', value: '弱' },
    // 有没有下雨下雪
    { name: '降水', value: '没有雨雪' },
    // 特殊天气：没有就写「无」；要试预警样式，把它改成「轻雾」或「大风蓝色预警」
    { name: '特殊天气', value: '无', wide: true }
  ],

  // 接下来几小时的预报（模拟）：每小时一格，time 是几点、temp 是温度、rain 是降水概率
  hours: [
    { time: '18:00', temp: 11, rain: 0 },
    { time: '19:00', temp: 10, rain: 10 },
    { time: '20:00', temp: 10, rain: 20 },
    { time: '21:00', temp: 9, rain: 30 },
    { time: '22:00', temp: 9, rain: 40 },
    { time: '23:00', temp: 8, rain: 50 }
  ]
};
