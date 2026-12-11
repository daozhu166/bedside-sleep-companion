import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {runReport, runDream} from './model.mjs';

const routes = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/app.mjs': ['app.mjs', 'text/javascript; charset=utf-8'],
  '/sampling.mjs': ['sampling.mjs', 'text/javascript; charset=utf-8'],
  '/rest.mjs': ['rest.mjs', 'text/javascript; charset=utf-8'],
  '/dream-voice.mjs': ['dream-voice.mjs', 'text/javascript; charset=utf-8'],
  '/report-facts.mjs': ['report-facts.mjs', 'text/javascript; charset=utf-8'],
  '/demo-dream.mjs': ['demo-dream.mjs', 'text/javascript; charset=utf-8'],
  '/images/night-lake.jpg': ['images/night-lake.jpg', 'image/jpeg'],
  '/images/travel-kit.jpg': ['images/travel-kit.jpg', 'image/jpeg'],
};

for (const track of ['bedtime', 'resleep', 'soundscape', 'nap-course', 'nap-alert', 'meditation', 'count-sheep']) {
  const file = 'audio/' + track + '.wav';
  routes['/' + file] = [file, 'audio/wav'];
}

function send(response, status, type, body) {
  response.writeHead(status, {
    'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'self'; media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'",
    'Referrer-Policy': 'no-referrer',
  });
  response.end(body);
}

function json(response, status, payload) {
  send(response, status, 'application/json; charset=utf-8', JSON.stringify(payload));
}

async function readJson(request) {
  const limit = 64 * 1024;
  let size = 0;
  const buffers = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= limit) buffers.push(chunk);
  }
  if (size > limit) throw new Error('提交内容超出允许长度。');
  let payload;
  try {
    payload = JSON.parse(Buffer.concat(buffers).toString('utf8'));
  } catch {
    throw new Error('提交内容格式有误。');
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('提交内容格式有误。');
  return payload;
}

export function createApp(config = {}) {
  return createServer(async (request, response) => {
    const {method, headers} = request;
    const path = request.url.split('?')[0];
    if (!/^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(headers.host ?? '')) {
      return json(response, 403, {reason: '无效的本地访问地址。'});
    }
    if (method === 'GET' && Object.hasOwn(routes, path)) {
      const [file, type] = routes[path];
      try {
        return send(response, 200, type, await readFile(new URL('./public/' + file, import.meta.url)));
      } catch {
        return json(response, 500, {reason: '页面暂时无法读取。'});
      }
    }
    if (method === 'GET' && path === '/api/config') {
      return json(response, 200, {modelAvailable: Boolean(config.key && config.model)});
    }
    if (method === 'POST' && ['/api/report', '/api/dream'].includes(path)) {
      if (headers.origin !== 'http://' + headers.host ||
          headers['content-type']?.split(';')[0] !== 'application/json') {
        return json(response, 403, {reason: '请从本机的 App 页面提交内容。'});
      }
      try {
        const data = await readJson(request);
        const result = await (path === '/api/report' ? runReport(data, config) : runDream(data, config));
        return json(response, 200, result);
      } catch (error) {
        return json(response, 400, {reason: error.message});
      }
    }
    return json(response, 404, {reason: '未找到此页面。'});
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 4173);
  const config = {key: process.env.OPENAI_API_KEY, model: process.env.OPENAI_MODEL};
  createApp(config).listen(port, '127.0.0.1', () => {
    process.stdout.write('床头睡眠伴侣 http://127.0.0.1:' + port + '\n');
  });
}
