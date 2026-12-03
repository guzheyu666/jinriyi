/* data/weather.js —— 天气假数据。
   首页的天气概况只从这里读。接真实接口后：city/district 来自定位逆地理编码，
   condition 和各数值来自天气接口，updatedAt 是接口数据的更新时间。 */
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
    { name: '湿度', value: '87%' },
    { name: '风', value: '东北风 4 级' },
    { name: '紫外线', value: '弱' }
  ]
};
