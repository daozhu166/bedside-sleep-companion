const symptoms = {
  witnessedPause: '他人反复目击停止呼吸',
  gasping: '睡中反复喘醒或憋醒',
  daytimeSleepiness: '白天经常明显嗜睡',
  habitualLoudSnoring: '经常大声打鼾',
  severeBreathlessnessNow: '当前严重呼吸困难',
};

const signalStates = ['usable', 'noise', 'missing', 'device-playback'];
const sourceStates = ['single-sleeper', 'unresolved'];
const observations = ['suspected-snore', 'breath-audible', 'no-distinct-sound', 'unclassified'];

function validId(value) {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(value);
}

export function validateNight(night) {
  if (!night || night.schemaVersion !== 1 || !validId(night.deviceId) || !validId(night.sessionId) ||
      !Number.isInteger(night.plannedWindows) || night.plannedWindows < 1 || night.plannedWindows > 5 ||
      !Array.isArray(night.clips) || night.clips.length > night.plannedWindows) {
    throw new Error('夜次格式无效，请检查协议版本、设备、夜次和采样窗口。');
  }
  const ids = new Set();
  const clips = night.clips.map(clip => {
    if (!clip || !validId(clip.id) || ids.has(clip.id) ||
        typeof clip.at !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(clip.at) ||
        !Number.isFinite(Date.parse(clip.at)) || !signalStates.includes(clip.signal) ||
        !sourceStates.includes(clip.source) || !observations.includes(clip.observation) ||
        !Number.isInteger(clip.seconds) || (clip.signal === 'missing' ? clip.seconds !== 0 :
          clip.seconds < 1 || clip.seconds > 60)) {
      throw new Error('片段格式无效、标识重复或超出支持的长度。');
    }
    ids.add(clip.id);
    return {id: clip.id, at: clip.at, seconds: clip.seconds, signal: clip.signal,
      source: clip.source, observation: clip.observation};
  });
  clips.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return {schemaVersion: 1, deviceId: night.deviceId, sessionId: night.sessionId,
    plannedWindows: night.plannedWindows, clips};
}

function acousticRow(clip) {
  if (clip.signal === 'missing') return {kind: 'missing', label: '未取得片段'};
  if (clip.signal === 'noise') return {kind: 'excluded', label: '噪声干扰，无法判断'};
  if (clip.signal === 'device-playback') return {kind: 'excluded', label: '设备播放了引导音，已排除'};
  if (clip.source === 'unresolved') return {kind: 'excluded', label: '声源未确认，无法归属'};
  if (clip.observation === 'unclassified') return {kind: 'excluded', label: '片段待复听'};
  const labels = {
    'suspected-snore': '片段含疑似鼾声',
    'breath-audible': '片段可听见呼吸声',
    'no-distinct-sound': '片段未听见明显呼吸声或鼾声',
  };
  return {kind: clip.observation === 'suspected-snore' ? 'suspected-snore' : 'observed', label: labels[clip.observation]};
}

function adviceFromSymptoms(reported) {
  const reasons = [...new Set(reported)].map(key => symptoms[key]);
  if (reported.includes('severeBreathlessnessNow')) {
    return {level: 'emergency', title: '立即联系当地急救服务', reasons,
      action: '来自你填报的当前严重呼吸困难。现在联系当地急救服务，勿等待夜间记录。'};
  }
  if (reported.some(key => key !== 'habitualLoudSnoring')) {
    return {level: 'seek-evaluation', title: '建议尽快预约就医评估', reasons,
      action: '联系睡眠医学门诊、呼吸科或全科医生，描述目击情况和白天症状。由医生判断是否需要睡眠检查。'};
  }
  if (reported.length) {
    return {level: 'routine-review', title: '建议咨询医生', reasons,
      action: '经常大声打鼾可以在常规门诊讨论。可带上录音时间、睡姿和同住者的观察。'};
  }
  return {level: 'observe', title: '继续观察和记录', reasons,
    action: '如果出现反复憋醒、有人目击呼吸停顿，或白天经常明显嗜睡，可预约就医评估。'};
}

export function assessRespiratory({night, reported = []} = {}) {
  const snapshot = validateNight(night);
  if (!Array.isArray(reported) || reported.some(key => !Object.hasOwn(symptoms, key))) {
    throw new Error('症状选项无效。');
  }
  const rows = snapshot.clips.map(clip => ({...clip, ...acousticRow(clip)}));
  const usable = rows.filter(row => row.kind === 'observed' || row.kind === 'suspected-snore');
  const suspected = usable.filter(row => row.kind === 'suspected-snore');
  const advice = adviceFromSymptoms(reported);
  return {
    schemaVersion: 1,
    ruleVersion: 'respiratory-observation-1',
    deviceId: snapshot.deviceId, sessionId: snapshot.sessionId,
    coverage: {plannedWindows: snapshot.plannedWindows, receivedWindows: rows.length,
      usableWindows: usable.length, usableSeconds: usable.reduce((sum, clip) => sum + clip.seconds, 0)},
    acoustic: suspected.length ? '片段中记录到疑似鼾声' :
      usable.length ? '可用片段中未记录到疑似鼾声' : '可用片段不足，无法判断',
    rows, suspectedClipIds: suspected.map(clip => clip.id), advice,
    everyday: advice.level === 'emergency' ? [] : [
      '在舒适的情况下试试侧卧，记录不同睡姿下的声音变化。',
      '减少睡前饮酒，保留典型片段和发生时间，便于回顾或就医。',
    ],
    limitation: '仅反映取样时段的声音。短录音不能确诊或排除睡眠呼吸暂停及其他呼吸疾病。',
  };
}
