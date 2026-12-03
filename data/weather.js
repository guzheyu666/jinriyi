/* data/weather.js —— 天气假数据。
   首页的天气概况只从这里读：想改城市、改数字，只动这个文件，
   index.html 和 render.js 都不用碰。将来接真的天气接口，也只需要换掉这一个文件。 */
window.JRYI_WEATHER = {
  city: '杭州',
  condition: '阴天',
  items: [
    { name: '城市', value: '杭州' },
    { name: '温度', value: '12°C' },
    { name: '体感', value: '10°C' },
    { name: '湿度', value: '87%' },
    { name: '风', value: '东北风 4 级' },
    { name: '紫外线', value: '弱' }
  ]
};
