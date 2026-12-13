const port = process.env.PORT ?? '4173';
const token = process.env.BEDSIDE_DEVICE_TOKEN;
if (!token) throw new Error('请通过环境变量提供本机的 BEDSIDE_DEVICE_TOKEN。');

const origin = 'http://127.0.0.1:' + port;
const pcm = Buffer.alloc(32000);
for (let i = 0; i < 16000; i++) {
  pcm.writeInt16LE(Math.round(1500 * Math.sin(2 * Math.PI * 220 * i / 16000)), i * 2);
}
const night = {schemaVersion: 1, deviceId: 'usb-bridge-demo', sessionId: 'sample-20261213',
  plannedWindows: 3, clips: [{id: 'w1', at: '2026-12-12T15:45:00Z', signal: 'usable',
    source: 'single-sleeper', observation: 'unclassified', seconds: 1}]};

for (const [path, type, body] of [
  ['/api/device/audio', 'application/octet-stream', pcm],
  ['/api/device/respiratory', 'application/json', JSON.stringify(night)],
]) {
  const response = await fetch(origin + path, {
    method: 'POST', headers: {authorization: 'Bearer ' + token, 'content-type': type}, body,
    signal: AbortSignal.timeout(5000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.reason);
  console.log(path, JSON.stringify(result, null, 2));
}
