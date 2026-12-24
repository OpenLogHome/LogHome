// Explicit, idempotent registration; never replace an existing operator configuration.
// 写入生产库前请先确认（共享状态变更）。
const id = 'log-annual-report';
async function register(miniapps, lab, env = process.env) {
  const metadata = {
    id, name: '原木年度报告', icon: '/static/icons/log-annual-report.svg',
    description: '仿网易云年度报告：阅读、创作、社区回声与林间收获，翻动年轮回顾你的一年，可生成分享卡片。',
    debugUrl: env.LOG_ANNUAL_REPORT_DEBUG_URL || 'http://127.0.0.1:8792/log-annual-report/',
    productionUrl: env.LOG_ANNUAL_REPORT_PRODUCTION_URL || 'https://miniapps.loghome.ink/log-annual-report/',
    enabled: true, sortOrder: 40, minClientVersion: 0
  };
  const existing = (await miniapps.all(true)).find(app => app.id === id);
  const app = existing || await miniapps.save(metadata);
  const existingEntry = (await lab.all(true)).find(item => item.id === id);
  const entry = existingEntry || await lab.save({
    id, miniappId: id, name: metadata.name, nameEn: 'LogHome Annual Report', icon: metadata.icon,
    description: metadata.description,
    descriptionEn: 'Review your reading, writing, community moments and forest harvest, then generate an annual sharing card.',
    enabled: true, sortOrder: 40
  });
  return {status: existing ? 'already-registered' : 'registered', app, entry};
}
async function promote(query, env = process.env) {
  const baseUrl = (env.LOG_ANNUAL_REPORT_PRODUCTION_URL || 'https://miniapps.loghome.ink/log-annual-report/').replace(/\/$/, '');
  const targetUrl = '/pages/apps/miniapp?id=log-annual-report';
  const existingTags = await query('SELECT tag_id FROM library_index_tags WHERE jump_url = ?', [targetUrl]);
  if (!existingTags.length) {
    await query(
      `INSERT INTO library_index_tags (tag_name, tag_icon, tag_color, jump_url, order_index, is_active, create_time, update_time)
       VALUES (?, ?, ?, ?, 0, 1, NOW(), NOW())`,
      ['原木年度报告', baseUrl + '/assets/promotion-icon.svg', '#E8A849', targetUrl],
    );
  }
  const pageUrl = '/pages/library';
  const imageUrl = baseUrl + '/assets/promotion-2026-v1.jpg';
  const existingPosters = await query(
    'SELECT id FROM popup_posters WHERE page_url = ? AND target_url = ? AND image_url = ?',
    [pageUrl, targetUrl, imageUrl],
  );
  if (!existingPosters.length) {
    await query(
      `INSERT INTO popup_posters (page_url, image_url, target_url, start_time, end_time)
       VALUES (?, ?, ?, ?, ?)`,
      [
        pageUrl, imageUrl, targetUrl,
        env.LOG_ANNUAL_REPORT_PROMOTION_START || '2026-12-25 00:00:00',
        env.LOG_ANNUAL_REPORT_PROMOTION_END || '2027-01-31 23:59:59',
      ],
    );
  }
  return {
    tag: existingTags.length ? 'already-configured' : 'added',
    poster: existingPosters.length ? 'already-configured' : 'added',
  };
}
if (require.main === module) {
  const {query} = require('../sql');
  const {createRegistry} = require('../bin/miniapps');
  const {createLabRegistry} = require('../bin/lab');
  const miniapps = createRegistry(query);
  register(miniapps, createLabRegistry(query, miniapps)).then(async result => {
    const promotion = process.argv.includes('--promote') ? await promote(query) : undefined;
    console.log(JSON.stringify({...result, promotion}));
    process.exit(0);
  }).catch(error => {
    console.error('注册失败：', error.status ? error.message : (error.code || '数据库操作失败'));
    process.exit(1);
  });
}
module.exports = {register, promote};
