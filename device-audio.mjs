export function measurePcm16(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 16000 || bytes.length > 640000 || bytes.length % 2 !== 0) {
    throw new Error('音频应为 0.5 至 20 秒、16 kHz、单声道、有符号 16 位小端 PCM。');
  }
  const count = bytes.length / 2;
  let sumSquares = 0;
  let peak = 0;
  let clipped = 0;
  for (let offset = 0; offset < bytes.length; offset += 2) {
    const magnitude = Math.abs(bytes.readInt16LE(offset));
    peak = Math.max(peak, magnitude);
    sumSquares += magnitude * magnitude;
    if (magnitude >= 32760) clipped++;
  }
  const rms = Math.sqrt(sumSquares / count);
  const dbfs = rms === 0 ? null : Math.round(20 * Math.log10(rms / 32768) * 10) / 10;
  return {
    sampleRate: 16000, sampleCount: count, seconds: count / 16000,
    rmsDbfs: dbfs, peak, clippedSamples: clipped,
    quality: clipped > count * 0.005 ? 'clipped' : rms < 32 ? 'low-level' : 'needs-review',
  };
}
