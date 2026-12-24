// Explicit, idempotent registration; never replace an existing operator configuration.
// 写入生产库前请先确认（共享状态变更）。
const {query} = require('../sql');
const {createRegistry} = require('../bin/miniapps');
(async () => {
  const registry = createRegistry(query);
  const existing = (await registry.all(true)).find(app => app.id === 'log-annual-report');
  if (existing) {
    console.log(JSON.stringify({status: 'already-registered', app: existing}));
  } else {
    const app = await registry.save({
      id: 'log-annual-report', name: '原木年度报告', icon: '/static/icons/log-annual-report.svg',
      description: '仿网易云年度报告：阅读、创作、社区回声与林间收获，翻动年轮回顾你的一年，可生成分享卡片。',
      debugUrl: process.env.LOG_ANNUAL_REPORT_DEBUG_URL || 'http://127.0.0.1:8792/log-annual-report/',
      productionUrl: process.env.LOG_ANNUAL_REPORT_PRODUCTION_URL || 'https://miniapps.loghome.ink/log-annual-report/',
      enabled: true, sortOrder: 0
    });
    console.log(JSON.stringify({status: 'registered', app}));
  }
  process.exit(0);
})().catch(error => {
  console.error('注册失败：', error.status ? error.message : (error.code || '数据库操作失败'));
  process.exit(1);
});