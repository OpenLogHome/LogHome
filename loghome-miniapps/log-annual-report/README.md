# 原木年度报告（log-annual-report）

仿网易云音乐年度报告的社区个人年度回顾小程序（端口 8792）。全屏纵向翻页的"年轮"叙事：相遇 → 阅读 → 最读 → 深夜 → 写作 → 创作日历 → 社区回声 → 森林红石 → 年度关键词，末尾可生成分享卡片（Canvas PNG）。数据全部来自用户真实年度记录，无数据的章节自动跳过或显示鼓励文案。

## 架构

- `server/index.cjs`：票据鉴权（`POST /api/session` → `LOGHOME_API_URL` 的 `/users/token_by_cross_site` 换 JWT）+ 年度报告代理（`GET /api/report?year=` → 主后端 `GET /annual-report?year=`，按用户+年份缓存 5 分钟）+ 头像同源代理（`GET /api/avatar?url=`，仅白名单域名 codesocean.top / loghome.ink，限流 30/分/IP；因头像 CDN 重定向目标不带 CORS 头，Canvas 与封面经此代理读取）+ 静态托管 `dist/`。健康检查 `GET /api/config`。只读服务，无存档。
- `scripts/build.cjs`：esbuild + sass 构建 `src/main.js` 与 `src/Report.vue`（rpx 自动转 `calc(var(--rpx) * n)`）到 `dist/`。
- `src/main.js`：与原木容器（`pages/apps/miniapp`）的 postMessage 握手（ready/init/loaded/environment/pause/resume/close/back），也支持独立浏览器打开（URL `#ticket=<跨站票据>&theme=&locale=&year=`）。
- 声音：内置作者本人授权的曲目《逆光海岸》（撒撒果酱啦，`public/bgm.mp3`，构建时拷入 `dist/` 同源循环播放，独立增益 0.18）经 `MediaElementSource` 汇入主音量，与音效共用静音/暂停；加载失败或自动播放被拒时退回 WebAudio 程序化氛围垫（林间夜色垫音）。翻页风声、风铃、年度印章落章声仍程序化生成。封面"翻开年轮"按钮（用户手势）后启动并标注曲目署名，顶栏喇叭按钮一键静音；容器 iframe 带 `allow="autoplay"`，无手势的恢复播放被拒时借下一次翻页手势补播。
- 视觉：深夜森林 × 年轮 × 萤火粒子，每页独立色相；单 rAF 循环驱动粒子与数字滚动，DPR 上限 1.75，页面隐藏/容器 pause 时停帧停声。

## 运行

```sh
npm ci          # 安装依赖（vue 2.7 / vue-i18n / esbuild / sass）
npm run build   # 构建 dist/
npm start       # 生产模式（读 .env：PORT/BASE_PATH/LOGHOME_API_URL/ALLOWED_PARENT_ORIGINS/TRUST_PROXY）
npm run dev     # 开发模式（默认 LOGHOME_API_URL=http://127.0.0.1:9000，允许 9104/8080 父页面）
npm test        # 服务端单元测试
```

`node start-all.js`（上级目录）自动发现本目录并按 `miniapp` 元数据管理。

## 主后端依赖

需要 loghome-backend 提供 `GET /annual-report?year=YYYY`（JWT 鉴权，routes/annualReport.js），聚合阅读/写作/社区/树场/红石年度数据。本服务不直接连数据库。

## 注册与公告

1. 注册并加入实验室：运行 `node loghome-backend/scripts/register-log-annual-report.cjs`，脚本会注册小程序并添加“原木年度报告”实验室入口；已有配置不会被覆盖。debugUrl 默认指向本地 8792，productionUrl 默认为 `https://miniapps.loghome.ink/log-annual-report/`。也可在管理后台分别通过“小程序管理”和“原木实验室管理”配置。
2. 社区公告滚动：`library_roulous_chart` 表插入一条 `navigate_to = 'apps/miniapp?id=log-annual-report'` 的记录（社区页轮播点击后由通用容器打开）。
3. 生产部署：ECS 上本目录 `npm ci && node start-all.js restart log-annual-report`（或随管理器整体重启），Caddy/frpc 已按 basePath 反代 miniapps.loghome.ink。