import {advance, clipSeconds, createSession, labels, offsetClocks, offsetsFromClocks, recommended, windowMinutes} from './sampling.mjs';
import {initRest} from './rest.mjs';
import {initDreamVoice} from './dream-voice.mjs';
import {checkRecords, renderReport as formatReport} from './report-facts.mjs';
import {draftFromTemplate} from './demo-dream.mjs';

const el = id => document.getElementById(id);
const on = (id, event, handler) => el(id).addEventListener(event, handler);
const minute = 60000;
const dateFormat = new Intl.DateTimeFormat('zh-CN', {month: 'long', day: 'numeric'});
const timeFormat = new Intl.DateTimeFormat('en-GB', {hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});
const playable = ['breath', 'snore', 'quiet', 'noise'];
const storePrefix = 'bedside-v08:';
const onlineDemo = document.documentElement.dataset.preview === 'online';

function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(storePrefix + key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function save(key, value) {
  try {
    localStorage.setItem(storePrefix + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function node(tag, content = '', className = '') {
  const element = document.createElement(tag);
  element.textContent = content;
  element.className = className;
  return element;
}

function button(label, action) {
  const control = node('button', label, 'button outline');
  control.type = 'button';
  control.addEventListener('click', action);
  return control;
}

function startAt(clock) {
  const [hour, minuteOfHour] = clock.split(':').map(Number);
  const date = new Date();
  date.setDate(date.getDate() - 1);
  date.setHours(hour, minuteOfHour, 0, 0);
  return date.getTime();
}

function snapshot(session) {
  return session.windows.filter(w => w.outcome).map(w => ({
    id: w.id, time: timeFormat.format(w.capturedAt ?? w.start + windowMinutes * minute), result: w.outcome,
  }));
}

const sampleResults = ['snore', 'unobserved', 'breath', 'noise', 'quiet'];

function demoNight(offsets, start) {
  let session = createSession(offsets, start);
  for (const [index, window] of session.windows.entries()) {
    const at = start + window.minute * minute;
    const result = sampleResults[index];
    const signal = result === 'unobserved' ? 'unknown' : 'likelyAsleep';
    session = advance(session, at, signal);
    if (result !== 'unobserved') session = advance(session, at + clipSeconds * 1000, signal, 'completed', result);
    session = advance(session, window.end, signal);
  }
  return snapshot(session);
}

let plan = load('plan', {clock: '23:00', offsets: recommended});
let night = load('night', {start: startAt('23:00'), records: demoNight(recommended, startAt('23:00'))});
const oldDream = load('dream', {original:'',draft:''});
function blankDream(id=crypto.randomUUID()) {
  return {id, date:Date.now(), original:'', drafts:{}, voiceCount:0, mood:''};
}
const journal = load('journal', [Object.assign(blankDream('current'), {
  original:oldDream.original, drafts:{novel:oldDream.draft}
})]);
let dream = journal.find(item=>item.id===load('active-dream','')) ?? journal[0] ?? blankDream();
let style='novel';
let modelAvailable = false;
let reportVersion = 0;
let dreamVersion = 0;
let simulation = null;
let cursor = null;
let clock = 0;
const audio = new Audio();
let playback = null;
let reportReplay = null;
let recordFilter = 'all';
let feelings = load('feelings', {});
const tabs = ['wake', 'rest', 'dream', 'night'];
const rest = initRest({beforeAudio() {
  clearPlayback();
  dreamVoice.pausePlayback();
}, load, save});
const dreamVoice = initDreamVoice(() => {
  clearPlayback();
  rest.interruptPlayback();
}, count=>{
  if(dream.voiceCount!==count){
    dream.voiceCount=count;
    saveDream();
  }
});

function clearPlayback() {
  if (!playback) return;
  audio.pause();
  audio.removeAttribute('src');
  URL.revokeObjectURL(playback.url);
  playback = null;
  syncPlayButtons();
}

function syncPlayButtons() {
  for (const control of document.querySelectorAll('[data-clip]')) {
    const playing = control.dataset.clip === playback?.id;
    control.textContent = playing ? '停止' : control === reportReplay ? '回听片段' : '播放';
    control.setAttribute('aria-pressed', String(playing));
  }
}

function demoWave(result) {
  const rate = 8000;
  const size = rate * clipSeconds;
  const bytes = new ArrayBuffer(44 + 2 * size);
  const header = new DataView(bytes);
  const mark = (offset, value) => [...value].forEach((ch, index) => header.setUint8(offset + index, ch.charCodeAt(0)));
  mark(0, 'RIFF');
  header.setUint32(4, bytes.byteLength - 8, true);
  mark(8, 'WAVE');
  mark(12, 'fmt ');
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, 1, true);
  header.setUint32(24, rate, true);
  header.setUint32(28, 2 * rate, true);
  header.setUint16(32, 2, true);
  header.setUint16(34, 16, true);
  mark(36, 'data');
  header.setUint32(40, size * 2, true);
  for (let i = 0; i < size; i++) {
    const t = i / rate;
    const envelope = Math.max(0, Math.sin(t * 1.8)) ** 4;
    const noise = (Math.random() - .5) * 2;
    const sound = {breath: envelope * noise * 430, snore: envelope * (Math.sin(t * 575) * 1050 + noise * 250),
      noise: noise * 480, quiet: noise * 20}[result];
    header.setInt16(44 + 2 * i, sound, true);
  }
  return new Blob([bytes], {type: 'audio/wav'});
}

async function play(record) {
  const same = playback?.id === record.id;
  clearPlayback();
  if (same) return;
  rest.interruptPlayback();
  dreamVoice.pausePlayback();
  const url = URL.createObjectURL(demoWave(record.result));
  playback = {id: record.id, url};
  audio.src = url;
  syncPlayButtons();
  try {
    await audio.play();
  } catch {
    if (playback?.url === url) {
      clearPlayback();
      el('timeline').setAttribute('aria-label', '这段演示音频无法播放。');
      el('play-message').textContent = '这段演示音频无法播放。';
    }
  }
}

audio.addEventListener('ended', clearPlayback);

function playButton(record) {
  const control = button('播放', () => play(record));
  control.dataset.clip = record.id;
  control.setAttribute('aria-label', '播放或停止 ' + record.time + ' 的演示录音');
  control.setAttribute('aria-pressed', 'false');
  return control;
}

function renderTimeline() {
  const records = night.records.filter(record => recordFilter === 'all' ||
    (recordFilter === 'snore' ? record.result === 'snore' : !playable.includes(record.result)));
  document.querySelectorAll('[data-filter]').forEach(control => {
    control.setAttribute('aria-pressed', String(control.dataset.filter === recordFilter));
  });
  el('timeline').replaceChildren(...records.map(record => {
    const line = node('li', '', 'record');
    const time = node('time', record.time);
    time.dateTime = record.time;
    line.append(time, node('span', labels[record.result]));
    if (playable.includes(record.result)) line.append(playButton(record));
    return line;
  }));
  el('timeline-empty').hidden = records.length !== 0;
  syncPlayButtons();
}

function feelingKey() {
  return new Date(night.start).toDateString();
}

function renderFeeling(message = '') {
  const selected = feelings[feelingKey()];
  document.querySelectorAll('[data-feeling]').forEach(control => {
    control.setAttribute('aria-pressed', String(control.dataset.feeling === selected));
  });
  el('feeling-status').textContent = message || (selected ? '已保存昨夜自评。' : '');
}

function renderNight() {
  el('night-date').textContent = dateFormat.format(night.start) + ' 夜间';
  el('plan-count').textContent = night.records.length;
  el('clip-count').textContent = night.records.filter(record => playable.includes(record.result)).length;
  el('snore-count').textContent = night.records.filter(record => record.result === 'snore').length;
  recordFilter = 'all';
  renderTimeline();
  renderFeeling();
  el('play-message').textContent = '';
  el('report').hidden = true;
  el('report').replaceChildren();
  el('report-button').disabled = false;
}

function switchTo(tab) {
  for (const name of tabs) {
    const current = name === tab;
    el(name).hidden = !current;
    const control = el(name + '-tab');
    control.classList.toggle('selected', current);
    if (current) control.setAttribute('aria-current', 'page');
    else control.removeAttribute('aria-current');
  }
  if (tab !== 'night') clearPlayback();
  if (tab !== 'dream') dreamVoice.closeCapture();
}

function routeFromHash() {
  const hash = location.hash.slice(1);
  switchTo(tabs.includes(hash) ? hash : 'wake');
}

async function post(path, payload) {
  const response = await fetch('./api/' + path, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(payload),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.reason);
  return result;
}

function refreshModelStatus() {
  el('model-status').textContent = modelAvailable ? '已配置晨报与梦记创作模型。' : '模型尚未配置。可以查看本地取样结果。';
}

function renderReport(result) {
  const report = el('report');
  const title = result.kind === 'ai' ? 'AI 晨报' : '晨报 · 取样记录';
  report.replaceChildren(node('h2', title), node('p', result.summary));
  reportReplay = null;
  if (result.kind === 'ai') report.append(node('p', result.focus));
  if (result.reason) report.append(node('p', result.reason, 'subtle small'));
  if (result.replayId) {
    const entry = night.records.find(record => record.id === result.replayId);
    if (entry) {
      reportReplay = playButton(entry);
      reportReplay.textContent = '回听片段';
      report.append(reportReplay);
      syncPlayButtons();
    }
  }
  const list = node('ul');
  result.rows.forEach(row => list.append(node('li', row.text)));
  report.append(list);
  if (result.kind !== 'ai') {
    if (modelAvailable && !el('report-consent').checked) {
      const consent = node('label', '', 'choice');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.addEventListener('change', () => { el('report-consent').checked = input.checked; });
      consent.append(input, '允许将时段和取样状态发送给模型');
      report.append(consent);
    }
    if (modelAvailable || result.kind === 'fallback') {
      report.append(button(result.kind === 'local' ? '生成晨报' : '重试晨报', generateReport));
    }
  }
}

async function generateReport() {
  const token = ++reportVersion;
  const records = structuredClone(night.records);
  const area = el('report');
  area.hidden = false;
  if (onlineDemo) {
    const facts = checkRecords(records);
    const focus = facts.some(record => record.result === 'snore') ? 'replay' : 'overview';
    const rows = facts.map(record => ({id: record.id, wording: 'plain'}));
    renderReport({kind: 'local', ...formatReport(facts, {focus, rows})});
    return;
  }
  area.replaceChildren(node('p', '正在整理这次的取样记录…'));
  el('report-button').disabled = true;
  try {
    const result = await post('report', {records, allowModel: el('report-consent').checked});
    if (token === reportVersion) {
      if (result.kind === 'ai') {
        night.report = result;
        save('night', night);
      }
      renderReport(result);
    }
  } catch {
    if (token === reportVersion) {
      area.replaceChildren(node('h2', '晨报暂不可用'),
        node('p', '生成未完成，下方仍可查看和回放已经保存的片段。'), button('重试晨报', generateReport));
    }
  } finally {
    if (token === reportVersion) el('report-button').disabled = false;
  }
}

function chosenClocks() {
  return [...el('clock-rows').querySelectorAll('input')].map(input => input.value);
}

function renderClocks(clocks) {
  el('clock-rows').replaceChildren(...clocks.map((clockValue, index) => {
    const row = node('div', '', 'clock-row');
    const label = node('label', '时段 ' + (index + 1));
    const input = document.createElement('input');
    input.type = 'time';
    input.required = true;
    input.id = 'clock-' + (index + 1);
    input.value = clockValue;
    input.addEventListener('input', () => { el('plan-error').textContent = ''; });
    label.htmlFor = input.id;
    row.append(label, input);
    if (clocks.length > 1) row.append(button('移除', () => {
      renderClocks(chosenClocks().filter((_, i) => i !== index));
      (el('clock-' + (index + 1)) ?? el('add-clock')).focus();
    }));
    return row;
  }));
  el('add-clock').disabled = clocks.length >= 5;
}

function editPlan() {
  el('bedtime').value = plan.clock;
  el('plan-error').textContent = '';
  renderClocks(offsetClocks(plan.clock, plan.offsets));
  el('plan-dialog').showModal();
}

function storeNight(records, start) {
  night = {records, start};
  reportVersion++;
  clearPlayback();
  const saved = save('night', night);
  renderNight();
  return saved;
}

function permitted() {
  if (el('record-consent').checked) return true;
  el('device-message').textContent = '请先允许这次分段录音演示。';
  return false;
}

function runNight() {
  if (!permitted()) return;
  simulation = null;
  el('sim-controls').hidden = true;
  const start = startAt(plan.clock);
  const saved = storeNight(demoNight(plan.offsets, start), start);
  el('device-message').textContent = saved ? '演示夜次已保存，在昨夜查看。' : '已生成演示夜次，浏览器无法保存。';
}

function startSimulation() {
  if (!permitted()) return;
  clock = startAt(plan.clock);
  simulation = createSession(plan.offsets, clock);
  cursor = clock;
  el('sim-controls').hidden = false;
  el('sim-pause').textContent = '暂停';
  el('device-message').textContent = '已开始夜次，等待第一个取样时段。';
}

function signal() {
  return el('sleep-signal').checked ? 'likelyAsleep' : 'unknown';
}

function setSignal() {
  if (simulation?.active) {
    simulation = advance(simulation, cursor, signal());
    if (!simulation.active) el('device-message').textContent = '本段采集中断，可以在窗口内继续。';
  }
}

function describeSimulation() {
  const count = simulation.windows.filter(w => w.outcome !== null).length;
  const details = simulation.active ? '正在录制 20 秒演示片段。' : '当前没有录音。';
  el('device-message').textContent = '模拟时钟 ' + timeFormat.format(cursor) + '。' + details +
    ' 已处理 ' + count + ' / ' + simulation.windows.length + ' 个时段。';
}

function finishSimulation() {
  if (!simulation) return;
  simulation = advance(simulation, cursor, signal(), 'end');
  const saved = storeNight(snapshot(simulation), clock);
  simulation = null;
  el('sim-controls').hidden = true;
  el('device-message').textContent = saved ? '夜次已保存，包括跳过及中断的时段。' : '夜次已生成，浏览器无法保存。';
}

function togglePause() {
  if (!simulation) return;
  const event = simulation.paused ? 'resume' : 'pause';
  simulation = advance(simulation, cursor, signal(), event);
  el('sim-pause').textContent = simulation.paused ? '继续' : '暂停';
  if (simulation.paused) el('device-message').textContent = '已暂停，可以随时继续本夜次。';
  else describeSimulation();
}

function stepSimulation() {
  if (!simulation) return;
  if (simulation.active) {
    const window = simulation.windows.find(w => w.id === simulation.active.id);
    cursor = simulation.active.start + clipSeconds * 1000;
    const result = window.minute % 2 === 0 ? 'snore' : 'breath';
    simulation = advance(simulation, cursor, signal(), 'completed', result);
  } else {
    const window = simulation.windows.find(w => !w.outcome);
    if (!window) return finishSimulation();
    const center = window.start + windowMinutes * minute;
    if (cursor < center) cursor = center;
    else if (simulation.paused || signal() !== 'likelyAsleep') cursor = window.end;
    simulation = advance(simulation, cursor, signal());
  }
  if (simulation.ended) finishSimulation();
  else describeSimulation();
}

function listDreams() {
  const query=el('dream-search').value.trim().toLowerCase();
  const list=el('dream-list');
  list.replaceChildren();
  for (const item of journal) {
    const date=dateFormat.format(item.date)+' '+timeFormat.format(item.date);
    const meta=[date,item.mood,item.voiceCount?item.voiceCount+' 段录音':''].filter(Boolean).join(' · ');
    if (!(meta+item.original).toLowerCase().includes(query)) continue;
    const row=button(item.original.trim().slice(0,26)||'语音梦记',()=>openDream(item));
    row.append(node('small',meta));
    row.setAttribute('aria-pressed',item===dream);
    list.append(row);
  }
  if (!list.children.length) list.append(node('p',query?'没有匹配的梦境':'记下第一段，梦记会出现在这里。','subtle small'));
}

function saveDream() {
  const index=journal.indexOf(dream);
  const hasContent=dream.original.trim()||dream.voiceCount||Object.values(dream.drafts).some(Boolean);
  if(hasContent && index<0) journal.unshift(dream);
  if(!hasContent && index>=0) journal.splice(index,1);
  if(save('journal',journal)){
    save('active-dream',dream.id);
    localStorage.removeItem(storePrefix+'dream');
    el('dream-save').textContent='已自动保存到本机';
  }else el('dream-save').textContent='浏览器无法保存，请先复制文字。';
  listDreams();
}

function renderDream() {
  el('dream-text').value=dream.original;
  el('dream-date').textContent=dateFormat.format(dream.date)+' '+timeFormat.format(dream.date);
  el('draft-text').value=dream.drafts[style]??'';
  el('draft-block').hidden=!Object.hasOwn(dream.drafts,style) || !dream.drafts[style];
  for (const item of el('dream-style').children) item.setAttribute('aria-pressed',item.value===style);
  for (const item of el('moods').children) item.setAttribute('aria-pressed',item.textContent===dream.mood);
  listDreams();
}

function openDream(item) {
  if(!dreamVoice.canSwitch()) return;
  dreamVersion++;
  dream=item;
  style='novel';
  save('active-dream',dream.id);
  el('dream-consent').checked=false;
  el('dream-message').textContent=el('dream-save').textContent='';
  el('dream-create').disabled=false;
  renderDream();
  dreamVoice.open(dream.id);
  el('dream-title').scrollIntoView({block:'start'});
}

async function generateDream() {
  if (!el('dream-text').value.trim()) {
    el('dream-message').textContent = '先记下几句，再生成草稿。';
    el('dream-text').focus();
    return;
  }
  if (dream.drafts[style] && !confirm('替换当前风格的草稿？原文和其他风格会保留。')) return;
  if (onlineDemo) {
    dream.drafts[style] = draftFromTemplate(dream.original,style);
    renderDream();
    saveDream();
    el('dream-message').textContent = '模板草稿已生成，可继续编辑。';
    return;
  }
  if (!el('dream-consent').checked) {
    el('dream-message').textContent = '请先同意发送这条梦记。';
    return;
  }
  const token = ++dreamVersion;
  const current = dream.original;
  el('dream-create').disabled = true;
  el('dream-message').textContent = '正在生成草稿…';
  try {
    const result = await post('dream', {dream: current, style, allowModel: true});
    if (token !== dreamVersion) return;
    if (result.kind === 'ai') {
      dream.drafts[style] = result.draft;
      renderDream();
      saveDream();
      el('dream-message').textContent = '草稿已生成。可以编辑，也可以回看原稿。';
    } else {
      el('dream-message').textContent = result.reason;
    }
  } catch {
    if (token === dreamVersion) el('dream-message').textContent = '暂时无法生成，已保留原稿，可以重试。';
  } finally {
    if (token === dreamVersion) el('dream-create').disabled = false;
  }
}

function changeDreamDraft(key, value) {
  dreamVersion++;
  if(key==='draft') dream.drafts[style]=value;
  else dream[key]=value;
  saveDream();
  el('dream-create').disabled = false;
  el('dream-message').textContent = '';
}

for (const tab of tabs) {
  on(tab + '-tab', 'click', () => {
    if (location.hash !== '#' + tab) history.pushState(null, '', '#' + tab);
    switchTo(tab);
  });
}
window.addEventListener('hashchange', routeFromHash);
document.querySelectorAll('[data-filter]').forEach(control => control.addEventListener('click', () => {
  clearPlayback();
  recordFilter = control.dataset.filter;
  renderTimeline();
}));
document.querySelectorAll('[data-feeling]').forEach(control => control.addEventListener('click', () => {
  const key = feelingKey();
  const current = control.dataset.feeling;
  if (feelings[key] === current) delete feelings[key];
  else feelings[key] = current;
  const stored = save('feelings', feelings);
  renderFeeling(stored ? '' : '浏览器无法保存本次自评。');
}));
on('plan-button', 'click', editPlan);
on('device-button', 'click', () => el('device-dialog').showModal());
on('report-button', 'click', () => {
  if (night.report) {
    el('report').hidden = false;
    renderReport(night.report);
  } else {
    generateReport();
  }
});
on('bedtime', 'input', () => { el('plan-error').textContent = ''; });
on('add-clock', 'click', () => {
  const clocks = chosenClocks();
  renderClocks([...clocks, '']);
  el('clock-' + (clocks.length + 1)).focus();
});
on('recommended', 'click', () => {
  el('plan-error').textContent = '';
  if (el('bedtime').value) renderClocks(offsetClocks(el('bedtime').value, recommended));
  else el('bedtime').reportValidity();
});
on('plan-form', 'submit', event => {
  event.preventDefault();
  try {
    const next = {clock: el('bedtime').value, offsets: offsetsFromClocks(el('bedtime').value, chosenClocks())};
    if (!save('plan', next)) throw new Error('浏览器无法保存计划。');
    plan = next;
    el('plan-dialog').close();
  } catch (error) {
    el('plan-error').textContent = error.message;
  }
});
document.querySelectorAll('[data-close]').forEach(control => control.addEventListener('click', () => el(control.dataset.close).close()));
on('simulate-night', 'click', runNight);
on('start-sim', 'click', startSimulation);
on('sleep-signal', 'change', setSignal);
on('record-consent', 'change', () => { if (!el('record-consent').checked) finishSimulation(); });
on('sim-step', 'click', stepSimulation);
on('sim-pause', 'click', togglePause);
on('sim-end', 'click', finishSimulation);
on('dream-create', 'click', generateDream);
on('dream-search','input',listDreams);
on('dream-new','click',()=>openDream(blankDream()));
on('dream-delete','click',async()=>{
  if (!dreamVoice.canSwitch() || !confirm('删除这篇梦的全部原声、文字及各版草稿？')) return;
  try {
    await dreamVoice.erase();
    const index=journal.indexOf(dream);
    if(index>=0) journal.splice(index,1);
    if(!save('journal',journal)) throw Error();
    localStorage.removeItem(storePrefix+'dream');
    openDream(journal[0]??blankDream());
  } catch { el('dream-save').textContent='删除未完成，请重试。'; }
});
for(const item of el('dream-style').children) item.onclick=()=>{
  dreamVersion++;
  style=item.value;
  el('dream-message').textContent='';
  el('dream-create').disabled=false;
  renderDream();
};
for(const item of el('moods').children) item.onclick=()=>{
  dream.mood=dream.mood===item.textContent?'':item.textContent;
  saveDream();
  renderDream();
};
on('copy-story','click',async()=>{
  try{
    await navigator.clipboard.writeText(el('draft-text').value);
    el('dream-message').textContent='已复制这一稿。';
  }catch{
    el('draft-text').select();
    el('dream-message').textContent='已选中文字，请手动复制。';
  }
});
on('dream-text', 'input', () => changeDreamDraft('original', el('dream-text').value));
on('draft-text', 'input', () => changeDreamDraft('draft', el('draft-text').value));
on('import-dream', 'click', () => {
  const sample = '一座空车站，雨落在铁轨上。远处车灯亮了。我想上车，却发现站台变成了海边。';
  if(!dreamVoice.canSwitch()) return;
  openDream(blankDream());
  changeDreamDraft('original',sample);
  renderDream();
});
renderNight();
renderDream();
dreamVoice.open(dream.id);
routeFromHash();
el('systems-link').hidden = false;
if (onlineDemo) {
  el('preview-footer').textContent = '床头睡眠伴侣 · V' + document.documentElement.dataset.version + ' 在线演示';
  el('dream-creation-note').textContent = '三种风格独立保存，随时切换、修改或复制。';
  el('dream-create').textContent = '用模板生成草稿';
  el('dream-model-option').hidden = true;
  el('report-model-option').hidden = true;
  el('model-status').textContent = '在线演示使用样例取样与本地创作模板。';
} else {
  fetch('./api/config').then(response => response.json()).then(config => {
    modelAvailable = config.modelAvailable === true;
    refreshModelStatus();
  }).catch(refreshModelStatus);
}
