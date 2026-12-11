import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';

const site = new URL(process.argv[2]);
const assets = {
  'style.css': /text\/css/,
  'app.js': /javascript/,
  'rest.js': /javascript/,
  'sampling.js': /javascript/,
  'dream-voice.js': /javascript/,
  'demo-dream.js': /javascript/,
  'report-facts.js': /javascript/,
  'images/night-lake.jpg': /image\/jpeg/,
  'images/travel-kit.jpg': /image\/jpeg/,
  'audio/resleep.wav': /audio\//,
  'audio/nap-alert.wav': /audio\//,
};

async function checkSite() {
  const homepage = await fetch(site, {cache: 'no-cache', signal: AbortSignal.timeout(10000)});
  assert.equal(homepage.status, 200, '演示首页应可访问');
  const html = await homepage.text();
  assert.match(html, /data-preview="online"/);
  assert.match(html, /src="\.\/app\.js"/);
  for (const title of ['夜醒复睡', '小息', '梦记', '呼吸记录']) {
    assert.ok(html.includes(title), '未找到演示入口 ' + title);
  }
  await Promise.all(Object.entries(assets).map(async ([path, contentType]) => {
    const response = await fetch(new URL(path, site), {method: 'HEAD', signal: AbortSignal.timeout(10000)});
    assert.equal(response.status, 200, '演示资源应可访问 ' + path);
    assert.match(response.headers.get('content-type') ?? '', contentType, '资源类型错误 ' + path);
  }));
}

for (let attempt = 1; ; attempt++) {
  try {
    await checkSite();
    console.log('在线首页、四个入口与静态资源均可访问。', site.href);
    break;
  } catch (error) {
    if (attempt === 6) throw error;
    console.warn('等待 Pages 更新，稍后重试。', error.message);
    await delay(6000);
  }
}
