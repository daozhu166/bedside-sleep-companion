import test from 'node:test';
import assert from 'node:assert/strict';
import {advance, createSession, offsetClocks, offsetsFromClocks, validatePlan} from '../public/sampling.mjs';
import {checkRecords, renderReport, runDream, runReport} from '../model.mjs';

const records = [
  {id: 'w1', time: '00:30', result: 'snore'},
  {id: 'w2', time: '02:30', result: 'unobserved'},
  {id: 'w3', time: '04:30', result: 'noise'},
];
const at = minute => minute * 60000;
const asleep = 'likelyAsleep';
const aiOutline = {focus: 'replay', rows: records.map(({id}) => ({id, wording: 'conversational'}))};
const aiResponse = value => ({status: 'completed', output: [{content: [{type: 'output_text', text: value}]}]});
const config = fetch => ({key: 'test-key', model: 'test-model', fetch});
const modelResult = (data = aiOutline) => Response.json(aiResponse(JSON.stringify(data)));

test('按跨午夜的先后关系保存用户自选时段', () => {
  assert.deepEqual(offsetClocks('23:00', [30, 90, 270]), ['23:30', '00:30', '03:30']);
  assert.deepEqual(offsetsFromClocks('23:00', ['03:30', '23:30', '00:30']), [30, 90, 270]);
  assert.throws(() => offsetsFromClocks('23:00', ['00:00', '00:15']), /相隔/);
  assert.throws(() => validatePlan([90, 120, 150, 180, 210, 240]), /1 到 5/);
});

test('窗口外和无入睡提示时均不录音', () => {
  let session = advance(createSession([90], 0), at(74), asleep);
  assert.equal(session.active, null);
  session = advance(session, at(90), 'unknown');
  assert.equal(session.active, null);
  session = advance(session, at(105), 'unknown');
  assert.equal(session.windows[0].outcome, 'unobserved');
  assert.equal(advance(session, at(106), asleep).active, null);
});

test('每个窗口只保存一段完整录音', () => {
  let session = advance(createSession([90, 210], 0), at(90), asleep);
  assert.equal(session.active.id, 'w1');
  session = advance(session, at(90) + 10000, asleep, 'completed', 'snore');
  assert.equal(session.windows[0].outcome, null);
  session = advance(session, at(90) + 20000, asleep, 'completed', 'breath');
  assert.equal(session.windows[0].outcome, 'breath');
  assert.equal(advance(session, at(91), asleep).active, null);
  assert.equal(advance(session, at(210), asleep).active.id, 'w2');
});

test('录音被打断后可在同一个开放时段重新开始', () => {
  let session = advance(createSession([90], 0), at(90), asleep);
  session = advance(session, at(90) + 8000, asleep, 'pause');
  assert.equal(session.active, null);
  assert.equal(session.windows[0].outcome, null);
  session = advance(session, at(92), asleep, 'resume');
  assert.deepEqual(session.active, {id: 'w1', start: at(92)});
  session = advance(session, at(92) + 20000, asleep, 'completed', 'snore');
  assert.equal(session.windows[0].outcome, 'snore');
});

test('入睡提示中断后保留状态，错过时段仍可录后面的窗口', () => {
  let session = advance(createSession([90, 210], 0), at(90), asleep);
  session = advance(session, at(90) + 10000, 'unknown');
  assert.equal(session.active, null);
  assert.equal(session.windows[0].interrupted, true);
  session = advance(session, at(210), asleep);
  assert.equal(session.windows[0].outcome, 'interrupted');
  assert.equal(session.active.id, 'w2');
});

test('剩余时间不足 20 秒时不启动，用户结束后后续窗口标记未采集', () => {
  let session = advance(createSession([90, 210], 0), at(105) - 19000, asleep);
  assert.equal(session.active, null);
  session = advance(session, at(107), asleep, 'end');
  assert.equal(session.windows[0].outcome, 'missed');
  assert.equal(session.windows[1].outcome, 'stopped');
});

test('收到可用入睡提示仍可能错过窗口', () => {
  let session = advance(createSession([90, 210], 0), at(105) - 19000, asleep);
  session = advance(session, at(105), 'unknown');
  assert.equal(session.windows[0].outcome, 'missed');
});

test('晨报校验防止新增、漏报、错序和虚构的可回放状态', () => {
  assert.throws(() => checkRecords([...records, records[0]]), /重复/);
  assert.throws(() => renderReport(records, {focus: 'replay', rows: aiOutline.rows.slice(1)}), /覆盖/);
  assert.throws(() => renderReport(records, {focus: 'replay', rows: [...aiOutline.rows].reverse()}), /核实/);
  assert.throws(() => renderReport(records.slice(1), {focus: 'replay', rows: aiOutline.rows.slice(1)}), /不一致/);
  const result = renderReport(records, aiOutline);
  assert.equal(result.rows.length, 3);
  assert.equal(result.replayId, 'w1');
  assert.match(result.summary, /取得 2 段/);
  assert.match(result.rows[1].text, /留空/);
});

test('AI 晨报使用同一快照重试，并保留声音及缺录的原始事实', async () => {
  const bodies = [];
  const result = await runReport({records, allowModel: true}, config(async (_, request) => {
    bodies.push(JSON.parse(request.body));
    return bodies.length === 1 ? new Response('', {status: 503}) : modelResult();
  }));
  assert.equal(result.kind, 'ai');
  assert.deepEqual(bodies[0], bodies[1]);
  assert.equal(bodies[0].text.format.strict, true);
  assert.equal(bodies[0].store, false);
  assert.deepEqual(result.rows.map(row => row.id), ['w1', 'w2', 'w3']);
  assert.doesNotMatch(bodies[0].input, /音频/);
});

test('连续两次返回缺项时，晨报回退到完整记录并可重试', async () => {
  let attempts = 0;
  const result = await runReport({records, allowModel: true}, config(async () => {
    attempts++;
    return modelResult({focus: 'overview', rows: []});
  }));
  assert.equal(attempts, 2);
  assert.equal(result.kind, 'fallback');
  assert.equal(result.rows.length, 3);
  assert.match(result.reason, /同一批记录重试/);
});

test('未授权时报告和梦记都不会调用模型', async () => {
  let called = false;
  const settings = config(async () => { called = true; return modelResult(); });
  assert.equal((await runReport({records, allowModel: false}, settings)).kind, 'local');
  assert.equal((await runDream({dream: '梦到下雨。', style: 'novel', allowModel: false}, settings)).kind, 'failed');
  assert.equal(called, false);
});

test('梦记创作会使用原稿，临时错误后重试', async () => {
  const inputs = [];
  const result = await runDream({dream: '雨落在站台。', style: 'film', allowModel: true}, config(async (_, request) => {
    inputs.push(JSON.parse(JSON.parse(request.body).input));
    return inputs.length === 1 ? Response.json(aiResponse('')) : Response.json(aiResponse('外景，站台，雨。'));
  }));
  assert.deepEqual(inputs, [{style: '电影分镜', originalDream: '雨落在站台。'}, {style: '电影分镜', originalDream: '雨落在站台。'}]);
  assert.equal(result.draft, '外景，站台，雨。');
});
