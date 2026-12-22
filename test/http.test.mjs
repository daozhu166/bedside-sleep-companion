import assert from 'node:assert/strict';
import {once} from 'node:events';
import test from 'node:test';
import {createApp} from '../server.mjs';

async function startApp(t) {
  const server = createApp();
  t.after(() => new Promise(resolve => server.close(resolve)));
  const listening = once(server, 'listening');
  server.listen(0, '127.0.0.1');
  await listening;
  return 'http://127.0.0.1:' + server.address().port;
}

test('原型通过 HTTP 提供四个入口和音频资源', async t => {
  const origin = await startApp(t);
  const page = await fetch(origin);
  assert.equal(page.status, 200);
  const html = await page.text();
  for (const label of ['夜醒复睡', '小憩', '梦记', '呼吸记录']) {
    assert.ok(html.includes(label));
  }

  const audio = await fetch(origin + '/audio/count-sheep.wav');
  assert.equal(audio.status, 200);
  assert.equal(audio.headers.get('content-type'), 'audio/wav');
  const bytes = Buffer.from(await audio.arrayBuffer());
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
});

test('小憩 60 首音乐、24 条引导、4 首唤醒和两条提示均独立可访问', async t => {
  const origin = await startApp(t);
  const names = [
    ...Array.from({length:60}, (_,i) => 'music-'+String(i+1).padStart(2,'0')),
    ...[1,2,3,4].map(n => 'wake-'+n),
    ...['f','m'].flatMap(s => ['rise-'+s,...Array.from({length:12},(_,n) => 'guide-'+s+n)]),
  ];
  for(const name of names) {
    const result = await fetch(origin+'/audio/nap/'+name+'.mp3');
    assert.equal(result.status,200,name);
    assert.equal(result.headers.get('content-type'),'audio/mpeg');
    assert.ok((await result.arrayBuffer()).byteLength>10000, name);
  }
});

test('模型未配置时仍可通过 HTTP 获取原始取样结果', async t => {
  const origin = await startApp(t);
  const config = await fetch(origin + '/api/config');
  assert.deepEqual(await config.json(), {modelAvailable: false});

  const response = await fetch(origin + '/api/report', {
    method: 'POST',
    headers: {origin, 'content-type': 'application/json'},
    body: JSON.stringify({
      records: [{id: 'w1', time: '23:20', result: 'snore'}],
      allowModel: true,
    }),
  });
  assert.equal(response.status, 200);
  const report = await response.json();
  assert.equal(report.kind, 'local');
  assert.equal(report.rows[0].id, 'w1');
  assert.match(report.rows[0].text, /疑似鼾声/);
});
