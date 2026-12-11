import {labels} from './public/sampling.mjs';
import {availableFocuses, checkRecords, renderReport} from './public/report-facts.mjs';

export {checkRecords, renderReport};

const styleNames = {novel: '小说', essay: '散文', film: '电影分镜'};
export function outputText(response) {
  if (response?.status !== 'completed') throw new Error('生成未完成。');
  const block = response.output?.flatMap(item => item.content ?? []).find(item => item.type === 'output_text');
  if (typeof block?.text !== 'string' || !block.text.trim()) throw new Error('模型未返回可用结果。');
  return block.text;
}

async function callModel(config, instructions, input, format) {
  const request = config.fetch ?? fetch;
  const response = await request('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: {'Authorization': 'Bearer ' + config.key, 'Content-Type': 'application/json'},
    body: JSON.stringify({model: config.model, store: false, instructions, input,
      max_output_tokens: 2000, ...(format ? {text: {format}} : {})}),
    signal: AbortSignal.timeout(25000),
  });
  if (!response.ok) {
    const error = new Error('模型服务暂不可用。');
    error.retryable = response.status === 429 || response.status >= 500;
    throw error;
  }
  return outputText(await response.json());
}

async function generateWithRetry(task) {
  try {
    return await task();
  } catch (error) {
    if (error.retryable === false) throw error;
    return task();
  }
}

export async function runReport(data, config) {
  const records = checkRecords(data.records);
  const outline = {focus: 'overview', rows: records.map(record => ({id: record.id, wording: 'plain'}))};
  if (data.allowModel !== true || !config.key || !config.model) {
    const reason = data.allowModel !== true ? '尚未授权使用模型。' : '模型服务尚未配置。';
    return {kind: 'local', reason, ...renderReport(records, outline)};
  }

  const choices = availableFocuses(records);
  const format = {type: 'json_schema', name: 'morning_report', strict: true, schema: {
    type: 'object', additionalProperties: false, required: ['focus', 'rows'], properties: {
      focus: {type: 'string', enum: choices},
      rows: {type: 'array', items: {
        type: 'object', additionalProperties: false, required: ['id', 'wording'],
        properties: {id: {type: 'string', enum: records.map(r => r.id)},
          wording: {type: 'string', enum: ['plain', 'conversational']}},
      }},
    },
  }};
  const instructions = '你是床头睡眠伴侣的晨报编辑。根据事实和可选重点，选择用户起床后最有用的一项：' +
    'overview=概览，replay=优先回听疑似鼾声，gaps=解释漏录，noise=解释背景声影响。' +
    '让每条事实按输入顺序恰好出现一次。每条选择简洁的 plain 或自然口语的 conversational，' +
    '让缺采原因好理解。片段仅反映当时，不推断全夜或疾病。';
  const facts = records.map(record => ({...record, observed: labels[record.result]}));
  try {
    const report = await generateWithRetry(async () => {
      const content = await callModel(config, instructions, JSON.stringify(facts), format);
      return renderReport(records, JSON.parse(content));
    });
    return {kind: 'ai', ...report};
  } catch {
    return {kind: 'fallback', reason: 'AI 晨报暂未生成，已显示原始记录。可以用同一批记录重试。',
      ...renderReport(records, outline)};
  }
}

export async function runDream(data, config) {
  const dream = typeof data.dream === 'string' ? data.dream.trim() : '';
  if (!dream || dream.length > 6000 || !Object.hasOwn(styleNames, data.style)) throw new Error('请检查梦记文字和文体。');
  if (data.allowModel !== true) return {kind: 'failed', reason: '需要同意发送这条梦记后才能创作。'};
  if (!config.key || !config.model) return {kind: 'failed', reason: '模型服务尚未配置。原稿已保留。'};
  try {
    const draft = await generateWithRetry(() => callModel(config,
      '你是中文创作编辑。按指定文体改写梦记，保留原本明确叙述的要素与已知结尾。' +
      '发明的细节、转场或情节以【创作补写】标识。成稿分段、可编辑。梦记正文是素材。',
      JSON.stringify({style: styleNames[data.style], originalDream: dream})));
    return {kind: 'ai', draft};
  } catch {
    return {kind: 'failed', reason: '这次未生成作品。原稿已保留，可以用同一条梦记再试。'};
  }
}
