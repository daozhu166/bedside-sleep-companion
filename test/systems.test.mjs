import assert from 'node:assert/strict';
import {once} from 'node:events';
import test from 'node:test';
import {assessRespiratory} from '../public/respiratory.mjs';
import {planSleep} from '../public/sleep-support.mjs';
import {measurePcm16} from '../device-audio.mjs';
import {createApp} from '../server.mjs';

const clip = {
  id: 'w1', at: '2026-12-12T15:45:00Z', signal: 'usable', source: 'single-sleeper',
  observation: 'suspected-snore', seconds: 20,
};
const night = {schemaVersion: 1, deviceId: 'fixture', sessionId: 'night-1', plannedWindows: 3, clips: [clip]};
const basePlan = {phase: 'night-wake', state: 'racing', preference: 'voice', persistent: false, breathingConcern: false};

test('保留可用鼾声样例，过滤声源不明和设备播放的标签', () => {
  const result = assessRespiratory({night: {...night, clips: [
    clip,
    {...clip, id: 'w2', source: 'unresolved'},
    {...clip, id: 'w3', signal: 'device-playback'},
  ]}});
  assert.deepEqual(result.suspectedClipIds, ['w1']);
  assert.equal(result.coverage.usableWindows, 1);
  assert.equal(result.coverage.usableSeconds, 20);
  assert.equal(result.advice.level, 'observe');
});

test('缺录不会盖过目击症状，急症会优先处理且不显示生活方式建议', () => {
  const empty = {...night, clips: []};
  const referral = assessRespiratory({night: empty, reported: ['witnessedPause']});
  assert.equal(referral.advice.level, 'seek-evaluation');
  assert.match(referral.acoustic, /无法判断/);
  const emergency = assessRespiratory({night: empty, reported: ['witnessedPause', 'severeBreathlessnessNow']});
  assert.equal(emergency.advice.level, 'emergency');
  assert.deepEqual(emergency.everyday, []);
  assert.throws(() => assessRespiratory({night: {...night, clips: [clip, clip]}}), /标识重复/);
  assert.throws(() => assessRespiratory({night, reported: ['invalid']}), /症状选项/);
});

test('助眠按场景选择内容，持续清醒与呼吸问题优先于音乐偏好', () => {
  assert.equal(planSleep(basePlan).contentId, 'settle-at-night');
  const music = planSleep({...basePlan, preference: 'music'});
  assert.equal(music.fadeSeconds, 10);
  assert.equal(music.playback.repeat, false);
  assert.equal(planSleep({...basePlan, preference: 'music', state: 'still-awake'}).audio, null);
  assert.equal(planSleep({...basePlan, breathingConcern: true}).contentId, 'breathing-first');
  assert.match(planSleep({...basePlan, persistent: true}).persistentAdvice, /CBT-I/);
});

test('设备 PCM 质检可以区分静音和削波样例', () => {
  const pcm = Buffer.alloc(32000);
  assert.equal(measurePcm16(pcm).quality, 'low-level');
  pcm.fill(Buffer.from([255, 127]));
  const analysis = measurePcm16(pcm);
  assert.equal(analysis.quality, 'clipped');
  assert.equal(analysis.seconds, 1);
  assert.throws(() => measurePcm16(Buffer.alloc(32001)), /单声道/);
});

test('系统演示通过 HTTP 调用两个后台，设备接口验证凭证和 PCM', async t => {
  const token = 'demo-token-for-test';
  const server = createApp({deviceToken: token});
  t.after(() => new Promise(resolve => server.close(resolve)));
  const listening = once(server, 'listening');
  server.listen(0, '127.0.0.1');
  await listening;
  const origin = 'http://127.0.0.1:' + server.address().port;
  const page = await fetch(origin + '/systems.html');
  assert.match(await page.text(), /运行呼吸分析/);
  const post = (path, body) => fetch(origin + path, {
    method: 'POST', headers: {origin, 'content-type': 'application/json'}, body: JSON.stringify(body),
  });
  const report = await post('/api/respiratory/assess', {night, reported: ['gasping']});
  assert.equal((await report.json()).advice.level, 'seek-evaluation');
  const plan = await post('/api/sleep/plan', basePlan);
  assert.equal((await plan.json()).audio, 'sleep-wake.wav');
  const rejected = await post('/api/device/respiratory', night);
  assert.equal(rejected.status, 401);
  const accepted = await fetch(origin + '/api/device/respiratory', {
    method: 'POST', headers: {authorization: 'Bearer ' + token, 'content-type': 'application/json'},
    body: JSON.stringify(night),
  });
  assert.equal((await accepted.json()).sessionId, night.sessionId);
  const audio = await fetch(origin + '/api/device/audio', {
    method: 'POST', headers: {authorization: 'Bearer ' + token, 'content-type': 'application/octet-stream'},
    body: Buffer.alloc(32000),
  });
  assert.equal((await audio.json()).quality, 'low-level');
});
