import {labels} from './sampling.mjs';

const playable = new Set(['breath', 'snore', 'quiet', 'noise']);
const phrasings = {
  breath: '这段能听见呼吸声。',
  snore: '这段有疑似鼾声，可以回听片段。',
  quiet: '这段没有听见可辨的呼吸声或鼾声。',
  noise: '背景声影响了辨听，这段暂时无法判断。',
  missed: '可用时段已结束，没有得到可回放的录音。',
  interrupted: '这个时段的录音被打断，结束前没有录到完整一段。',
  unobserved: '设备没有收到足以开始录音的入睡提示，这段留空。',
  stopped: '你结束了本次记录，这个时段没有录音。',
};
const focuses = {
  overview: '按时段看看昨夜的记录。',
  replay: '先听一段出现疑似鼾声的录音。',
  gaps: '有些时段没有录到，下面逐条说明。',
  noise: '有片段受背景声影响，结果里保留了这个情况。',
};

export function checkRecords(records) {
  if (!Array.isArray(records) || records.length < 1 || records.length > 5) {
    throw new Error('请提供当晚的取样记录。');
  }
  const clean = records.map(record => {
    if (typeof record?.id !== 'string' || !/^w[1-5]$/.test(record.id) ||
        typeof record.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(record.time) ||
        !Object.hasOwn(labels, record.result)) throw new Error('取样记录的格式有误。');
    return {id: record.id, time: record.time, result: record.result};
  });
  if (new Set(clean.map(r => r.id)).size !== clean.length) throw new Error('取样记录重复。');
  return clean.sort((a, b) => a.id.localeCompare(b.id));
}

export function availableFocuses(records) {
  const choices = ['overview'];
  if (records.some(r => r.result === 'snore')) choices.push('replay');
  if (records.some(r => !playable.has(r.result))) choices.push('gaps');
  if (records.some(r => r.result === 'noise')) choices.push('noise');
  return choices;
}

export function renderReport(records, plan) {
  const choices = availableFocuses(records);
  if (!choices.includes(plan?.focus) || !Array.isArray(plan?.rows) || plan.rows.length !== records.length) {
    throw new Error('晨报没有覆盖所有记录，或重点与记录不一致。');
  }
  const rows = records.map((fact, index) => {
    const line = plan.rows[index];
    if (line?.id !== fact.id || !['plain', 'conversational'].includes(line.wording)) {
      throw new Error('晨报包含无法核实的条目。');
    }
    const phrase = line.wording === 'plain' ? labels[fact.result] + '。' : phrasings[fact.result];
    return {id: fact.id, text: fact.time + ' · ' + phrase};
  });
  const recorded = records.filter(r => playable.has(r.result)).length;
  return {
    focus: focuses[plan.focus],
    replayId: plan.focus === 'replay' ? records.find(r => r.result === 'snore').id : null,
    summary: '计划 ' + records.length + ' 个时段，取得 ' + recorded + ' 段短录音。',
    rows,
  };
}
