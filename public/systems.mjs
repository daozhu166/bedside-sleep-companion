import {assessRespiratory} from './respiratory.mjs';
import {planSleep} from './sleep-support.mjs';

const element = id => document.getElementById(id);
const {preview, version} = document.documentElement.dataset;
let respiratoryPriority = false;
const scenarios = {
  snore: [['usable', 'single-sleeper', 'suspected-snore'], ['noise', 'single-sleeper', 'unclassified'],
    ['missing', 'unresolved', 'unclassified']],
  clean: [['usable', 'single-sleeper', 'breath-audible'], ['usable', 'single-sleeper', 'no-distinct-sound'],
    ['missing', 'unresolved', 'unclassified']],
  masked: [['usable', 'unresolved', 'suspected-snore'], ['device-playback', 'single-sleeper', 'suspected-snore'],
    ['missing', 'unresolved', 'unclassified']],
};

const evidence = {
  'aasm-relaxation': ['AASM 放松训练 · 条件性建议', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7853203/'],
  'aasm-stimulus': ['AASM 刺激控制 · 条件性建议', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7853203/'],
  'aasm-cbti': ['AASM 多组分 CBT-I · 强推荐', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7853203/'],
  'cochrane-music': ['Cochrane 音乐辅助 · 主观睡眠体验', 'https://www.cochrane.org/evidence/CD010459_music-insomnia-adults'],
  'nhlbi-symptoms': ['NHLBI 睡眠呼吸暂停症状', 'https://www.nhlbi.nih.gov/health/sleep-apnea/symptoms'],
};

function text(tag, content, className = '') {
  const node = document.createElement(tag);
  node.textContent = content;
  node.className = className;
  return node;
}

async function request(path, input) {
  if (preview === 'online') {
    return path === 'respiratory/assess' ? assessRespiratory(input) : planSleep(input);
  }
  const response = await fetch(new URL('./api/' + path, location.href), {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(input),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.reason);
  return body;
}

function makeNight() {
  const scenario = element('night-case').value;
  const clips = scenarios[scenario].map(([signal, source, observation], index) => ({
    id: 'window-' + (index + 1), at: ['2026-12-12T15:45:00Z', '2026-12-12T18:15:00Z', '2026-12-12T21:45:00Z'][index],
    signal, source, observation, seconds: signal === 'missing' ? 0 : 20,
  }));
  return {schemaVersion: 1, deviceId: 'demo-device', sessionId: 'demo-' + scenario, plannedWindows: 3, clips};
}

function renderRespiratory(report) {
  const {coverage, acoustic, advice, rows, everyday, limitation} = report;
  const observations = document.createElement('ul');
  for (const row of rows) {
    const time = new Date(row.at).toLocaleTimeString('zh-CN', {hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Shanghai'});
    observations.append(text('li', time + '　' + row.label));
  }
  const output = [
    text('h3', acoustic), text('p', '可用 ' + coverage.usableWindows + ' / ' + coverage.plannedWindows +
      ' 个计划窗口 · 可用声音 ' + coverage.usableSeconds + ' 秒', 'muted small'),
    observations, text('h3', advice.title, advice.level === 'emergency' ? 'system-urgent' : ''),
    text('p', advice.action),
  ];
  if (advice.reasons.length) output.push(text('p', '自报依据：' + advice.reasons.join('、'), 'small'));
  if (everyday.length) {
    const suggestions = document.createElement('ul');
    suggestions.append(...everyday.map(tip => text('li', tip)));
    output.push(suggestions);
  }
  output.push(text('p', limitation, 'subtle small'));
  element('respiratory-result').replaceChildren(...output);

  const priority = advice.level === 'emergency' || advice.level === 'seek-evaluation';
  if (priority !== respiratoryPriority) {
    respiratoryPriority = priority;
    element('sleep-demo').requestSubmit();
  }
}

async function runForm(form, resultId, operation) {
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    await operation(new FormData(form));
  } catch (error) {
    element(resultId).replaceChildren(text('p', error.message, 'system-urgent'));
  } finally {
    button.disabled = false;
  }
}

element('respiratory-demo').addEventListener('submit', event => {
  event.preventDefault();
  runForm(event.currentTarget, 'respiratory-result', async fields => {
    renderRespiratory(await request('respiratory/assess', {night: makeNight(), reported: fields.getAll('symptom')}));
  });
});

const player = new Audio();
const audioState = element('audio-status');
let activePlan;
let fadeTimer;
let playbackVersion = 0;
let planVersion = 0;

function stopPlayback(message = '') {
  playbackVersion++;
  clearInterval(fadeTimer);
  player.pause();
  element('play-session').hidden = !activePlan?.audio;
  element('stop-session').hidden = true;
  audioState.textContent = message;
}
player.addEventListener('ended', () => stopPlayback('本段结束。'));

function renderSleep(plan) {
  const output = [text('h3', plan.title), text('p', plan.cue)];
  if (plan.persistentAdvice) output.push(text('p', plan.persistentAdvice));
  element('sleep-result').replaceChildren(...output);
  element('sleep-evidence').replaceChildren(...plan.evidence.map(id => {
    const [label, url] = evidence[id];
    const link = text('a', label);
    link.href = url;
    return link;
  }));
  activePlan = plan;
  stopPlayback();
}

element('sleep-demo').addEventListener('submit', event => {
  event.preventDefault();
  const version = ++planVersion;
  activePlan = null;
  stopPlayback();
  element('sleep-evidence').replaceChildren();
  runForm(event.currentTarget, 'sleep-result', async () => {
    const plan = await request('sleep/plan', {
      phase: element('sleep-phase').value, state: element('sleep-state').value, preference: element('sleep-pref').value,
      persistent: element('persistent').checked,
      breathingConcern: respiratoryPriority || element('breathing-concern').checked,
    });
    if (version === planVersion) renderSleep(plan);
  });
});

element('play-session').addEventListener('click', async () => {
  if (!activePlan?.audio) return;
  const plan = activePlan;
  const version = ++playbackVersion;
  player.src = './audio/' + plan.audio;
  player.volume = plan.fadeSeconds ? 0.18 : 0.32;
  player.loop = Boolean(plan.fadeSeconds);
  element('play-session').hidden = true;
  element('stop-session').hidden = false;
  audioState.textContent = '正在播放';
  try {
    await player.play();
    if (version !== playbackVersion || !plan.fadeSeconds) return;
    const deadline = Date.now() + plan.seconds * 1000;
    fadeTimer = setInterval(() => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) stopPlayback('音乐已淡出。');
      else player.volume = 0.18 * Math.min(1, remaining / (plan.fadeSeconds * 1000));
    }, 200);
  } catch {
    if (version === playbackVersion) stopPlayback('音频未能播放，可重试。');
  }
});
element('stop-session').addEventListener('click', () => stopPlayback('已停止。'));
if (preview === 'online') element('systems-version').textContent = 'V' + version + ' 在线工程演示';
element('respiratory-demo').requestSubmit();
element('sleep-demo').requestSubmit();
