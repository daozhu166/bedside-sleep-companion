export const sleepContent = {
  'release-tension': {title: '松开身体紧绷', audio: 'sleep-onset.wav', seconds: 75,
    evidence: ['aasm-relaxation'], cue: '松开下巴和肩膀，呼吸保持自然。'},
  'settle-at-night': {title: '夜醒后安静下来', audio: 'sleep-wake.wav', seconds: 75,
    evidence: ['aasm-relaxation'], cue: '感受床的支撑，把注意力轻轻带回身体。'},
  'soft-music': {title: '轻柔背景音乐', audio: 'sleep-music.wav', seconds: 300, fadeSeconds: 10,
    evidence: ['cochrane-music'], cue: '用低音量播放，结束时渐弱至安静。'},
  quiet: {title: '安静休息', audio: null, seconds: null,
    evidence: [], cue: '放下屏幕，按自己的节奏安静休息。'},
  'change-activity': {title: '做一会儿安静的事', audio: null, seconds: null,
    evidence: ['aasm-stimulus'], cue: '如果在床上越躺越清醒，且起身安全，可以去光线柔和的地方做安静的事，困了再回床。不必盯着时间。'},
  'breathing-first': {title: '先留意呼吸状况', audio: null, seconds: null,
    evidence: ['nhlbi-symptoms'], cue: '先按呼吸提示处理。若当前严重呼吸困难，立即联系当地急救服务。'},
};

const choices = {
  phase: ['bedtime', 'night-wake'],
  state: ['tense', 'racing', 'still-awake', 'quiet'],
  preference: ['voice', 'music', 'silence'],
};

export function planSleep(input = {}) {
  for (const [name, allowed] of Object.entries(choices)) {
    if (!allowed.includes(input[name])) throw new Error('请选择有效的助眠场景、状态和偏好。');
  }
  if (typeof input.persistent !== 'boolean' || typeof input.breathingConcern !== 'boolean') {
    throw new Error('请明确填写持续困扰和呼吸问题选项。');
  }
  let contentId;
  if (input.breathingConcern) contentId = 'breathing-first';
  else if (input.state === 'still-awake') contentId = 'change-activity';
  else if (input.preference === 'silence') contentId = 'quiet';
  else if (input.preference === 'music') contentId = 'soft-music';
  else contentId = input.phase === 'bedtime' ? 'release-tension' : 'settle-at-night';

  const persistentAdvice = input.persistent
    ? '如果反复睡不好且影响白天活动，可与医生讨论失眠认知行为治疗（CBT-I）。'
    : '';
  const content = sleepContent[contentId];
  return {
    ruleVersion: 'sleep-support-1', contentId, ...content,
    evidence: [...content.evidence, ...(persistentAdvice ? ['aasm-cbti'] : [])],
    persistentAdvice,
    playback: {autoStop: true, repeat: false, showCountdown: false},
  };
}
