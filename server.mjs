import {accounts} from './accounts.mjs';
import {readdirSync} from 'node:fs';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {timingSafeEqual} from 'node:crypto';
import {runReport, runDream} from './model.mjs';
import {assessRespiratory} from './public/respiratory.mjs';
import {planSleep} from './public/sleep-support.mjs';
import {measurePcm16} from './device-audio.mjs';

const routes = {
  ...Object.fromEntries(readdirSync(new URL('./public/audio/nap/', import.meta.url))
    .filter(name => /^(music-\d{2}|guide-[fm](?:[0-9]|1[01])|wake-[1-4]|rise-[fm])\.mp3$/.test(name))
    .map(name => ['/audio/nap/' + name, ['audio/nap/' + name, 'audio/mpeg']])),
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/studio.mjs': ['studio.mjs', 'text/javascript; charset=utf-8'],
  '/app.mjs': ['app.mjs', 'text/javascript; charset=utf-8'],
  '/sampling.mjs': ['sampling.mjs', 'text/javascript; charset=utf-8'],
  '/rest.mjs': ['rest.mjs', 'text/javascript; charset=utf-8'],
  '/dream-voice.mjs': ['dream-voice.mjs', 'text/javascript; charset=utf-8'],
  '/report-facts.mjs': ['report-facts.mjs', 'text/javascript; charset=utf-8'],
  '/demo-dream.mjs': ['demo-dream.mjs', 'text/javascript; charset=utf-8'],
  '/systems.html': ['systems.html', 'text/html; charset=utf-8'],
  '/systems.mjs': ['systems.mjs', 'text/javascript; charset=utf-8'],
  '/respiratory.mjs': ['respiratory.mjs', 'text/javascript; charset=utf-8'],
  '/sleep-support.mjs': ['sleep-support.mjs', 'text/javascript; charset=utf-8'],
  '/images/night-lake.jpg': ['images/night-lake.jpg', 'image/jpeg'],
  '/images/travel-kit.jpg': ['images/travel-kit.jpg', 'image/jpeg'],
};

for (const track of ['bedtime', 'resleep', 'soundscape', 'nap-course', 'nap-alert', 'meditation', 'count-sheep',
  'sleep-onset', 'sleep-wake', 'sleep-music']) {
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

async function readBody(request, limit) {
  let size = 0;
  const buffers = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= limit) buffers.push(chunk);
  }
  if (size > limit) throw new Error('提交内容超出允许长度。');
  return Buffer.concat(buffers);
}

async function readJson(request) {
  const body = await readBody(request, 64 * 1024);
  let payload;
  try {
    payload = JSON.parse(body.toString('utf8'));
  } catch {
    throw new Error('提交内容格式有误。');
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('提交内容格式有误。');
  return payload;
}

const browserHandlers = {
  '/api/report': runReport,
  '/api/dream': runDream,
  '/api/respiratory/assess': assessRespiratory,
  '/api/sleep/plan': planSleep,
};

function hasDeviceToken(actual, token) {
  if (typeof actual !== 'string') return false;
  const left = Buffer.from(actual);
  const right = Buffer.from('Bearer ' + token);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function createApp(config = {}) {
  let members;
  const server=createServer(async (request, response) => {
    const {method, headers} = request;
    const path = request.url.split('?')[0];
    if (!/^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(headers.host ?? '')) {
      return json(response, 403, {reason: '无效的本地访问地址。'});
    }
    if(path.startsWith('/api/member/')){
      const local=headers.origin==='http://'+headers.host;
      const allowed=config.studioOrigin && headers.origin===config.studioOrigin;
      if(!local && !allowed)return json(response,403,{reason:'请检查后台允许的来源。'});
      if(allowed){
        response.setHeader('Access-Control-Allow-Origin',config.studioOrigin);
        response.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');
        response.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
      }
      if(method==='OPTIONS')return response.writeHead(204).end();
      if(method!=='POST'||headers['content-type']!=='application/json')return json(response,400,{reason:'需要 JSON 请求。'});
      try{
        members??=accounts(config);
        const result=await members.run(path.slice(12),await readJson(request),
          headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1],request.socket.remoteAddress);
        return json(response,200,result);
      }catch(e){
        const reason=/^[\u4e00-\u9fff]/.test(e.message)?e.message:'连接失败或服务超时。请检查设置，提交视频前请先检查历史任务。';
        return json(response,400,{reason});
      }
    }
    if (method === 'GET' && Object.hasOwn(routes, path)) {
      const [file, type] = routes[path];
      try {
        const bytes=await readFile(new URL('./public/' + file, import.meta.url));
        if(type.startsWith('audio/')){
          response.setHeader('Accept-Ranges','bytes');
          const range=/^bytes=(\d+)-(\d*)$/.exec(headers.range??'');
          if(range){
            const start=Number(range[1]),end=Math.min(bytes.length-1,range[2]?Number(range[2]):bytes.length-1);
            if(start>end){
              response.setHeader('Content-Range','bytes */'+bytes.length);
              return send(response,416,type,'');
            }
            response.setHeader('Content-Range','bytes '+start+'-'+end+'/'+bytes.length);
            return send(response,206,type,bytes.subarray(start,end+1));
          }
        }
        return send(response,200,type,bytes);
      } catch {
        return json(response, 500, {reason: '页面暂时无法读取。'});
      }
    }
    if (method === 'GET' && path === '/api/config') {
      return json(response, 200, {modelAvailable: Boolean(config.key && config.model)});
    }
    if (method === 'POST' && ['/api/device/respiratory', '/api/device/audio'].includes(path)) {
      if (!config.deviceToken) return json(response, 503, {reason: '未配置本机设备接入。'});
      if (!hasDeviceToken(headers.authorization, config.deviceToken)) {
        return json(response, 401, {reason: '设备认证失败。'});
      }
      try {
        if (path === '/api/device/audio' && headers['content-type'] === 'application/octet-stream') {
          return json(response, 200, measurePcm16(await readBody(request, 640000)));
        }
        if (path === '/api/device/respiratory' && headers['content-type'] === 'application/json') {
          const night = await readJson(request);
          return json(response, 200, assessRespiratory({night}));
        }
        return json(response, 415, {reason: '设备数据类型不受支持。'});
      } catch (error) {
        return json(response, 400, {reason: error.message});
      }
    }
    if (method === 'POST' && Object.hasOwn(browserHandlers, path)) {
      if (headers.origin !== 'http://' + headers.host ||
          headers['content-type']?.split(';')[0] !== 'application/json') {
        return json(response, 403, {reason: '请从本机的 App 页面提交内容。'});
      }
      try {
        const data = await readJson(request);
        const result = await browserHandlers[path](data, config);
        return json(response, 200, result);
      } catch (error) {
        return json(response, 400, {reason: error.message});
      }
    }
    return json(response, 404, {reason: '未找到此页面。'});
  });
  server.on('close',()=>members?.close());
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 4173);
  const config = {key: process.env.OPENAI_API_KEY, model: process.env.OPENAI_MODEL,
    studioOrigin:process.env.BEDSIDE_STUDIO_ORIGIN,deviceToken: process.env.BEDSIDE_DEVICE_TOKEN};
  createApp(config).listen(port, '127.0.0.1', () => {
    process.stdout.write('床头睡眠伴侣 http://127.0.0.1:' + port + '\n');
  });
}
