import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';

const site = new URL(process.argv[2]);
const {version} = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const commit = process.env.GITHUB_SHA;
const assets = {
  'style.css': /text\/css/,
  'app.js': /javascript/,
  'studio.js': /javascript/,
  'rest.js': /javascript/,
  'sampling.js': /javascript/,
  'dream-voice.js': /javascript/,
  'demo-dream.js': /javascript/,
  'report-facts.js': /javascript/,
  'systems.js': /javascript/,
  'respiratory.js': /javascript/,
  'sleep-support.js': /javascript/,
  'images/night-lake.jpg': /image\/jpeg/,
  'images/travel-kit.jpg': /image\/jpeg/,
  'audio/sleep-onset.wav': /audio\//,
  'audio/sleep-wake.wav': /audio\//,
  'audio/sleep-music.wav': /audio\//,
  'audio/nap/music-60.mp3': /audio\//,
  'audio/nap/guide-m11.mp3': /audio\//,
  'audio/nap/wake-1.mp3': /audio\//,
};

async function fetchPage(path) {
  const url = new URL(path, site);
  url.searchParams.set('build', commit ?? version);
  const result = await fetch(url, {cache: 'no-cache', signal: AbortSignal.timeout(10000)});
  assert.equal(result.status, 200, '演示资源应可访问 ' + path);
  return result;
}

async function checkSite() {
  const releaseResponse = await fetchPage('release.json');
  const release = await releaseResponse.json();
  assert.equal(release.version, version, '线上版本应与本次构建一致');
  if (commit) assert.equal(release.commit, commit, '线上提交应与本次构建一致');
  const homepage = await fetchPage('./');
  const html = await homepage.text();
  assert.match(html, /data-preview="online"/);
  assert.match(html, /src="\.\/app\.js"/);
  for (const title of ['夜醒复睡', '小憩', '梦记', '呼吸记录', '我的', 'AI 解析梦境', '音乐 · 60 首']) {
    assert.ok(html.includes(title), '未找到演示入口 ' + title);
  }
  const systemsPage = await fetchPage('systems.html');
  const systems = await systemsPage.text();
  assert.ok(systems.includes('呼吸监测与分析') && systems.includes('循证助眠'));
  assert.match(systems, /src="\.\/systems\.js"/);
  await Promise.all(Object.entries(assets).map(async ([path, contentType]) => {
    const response = await fetch(new URL(path, site), {method: 'HEAD', signal: AbortSignal.timeout(10000)});
    assert.equal(response.status, 200, '演示资源应可访问 ' + path);
    assert.match(response.headers.get('content-type') ?? '', contentType, '资源类型错误 ' + path);
  }));
}

for (let attempt = 1; ; attempt++) {
  try {
    await checkSite();
    console.log('已核对在线版本、提交、双系统页面及静态资源。', site.href);
    break;
  } catch (error) {
    if (attempt === 6) throw error;
    console.warn('等待 Pages 更新，稍后重试。', error.message);
    await delay(6000);
  }
}
