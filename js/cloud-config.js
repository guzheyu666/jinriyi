/* cloud-config.js —— 云同步要填的两个值（只有这两个）

   去 Supabase 建好项目之后，项目里左侧 Project Settings → API：
     · Project URL      → 填到下面的 url
     · anon public key  → 填到下面的 anonKey
   两个值都抄进去，保存，刷新设置页就能登录了。

   没填也不会坏：设置页的「账号」会显示「云同步还没配置」，
   其它功能（天气、建议、打卡、记录）完全照常，因为它们不依赖这里。

   安全说明（答辩会被问，答案在这一段的最后）：
   · anon key 是设计上就公开的，谁拿到都行——因为它本身不授予任何数据权限；
   · 真正的权限写在数据库的「行级安全策略」里：每一行都带 user_id，
     策略规定只能读写 user_id = 当前登录用户的行。
   · 绝对不要把这个 key 换成 service_role：那个能绕过策略，等于把整个库交出去。
*/
window.JRYI_CLOUD_CONFIG = {
  url: '',
  anonKey: '',
  table: 'jinriyi_backup'
};
