export const recommended = [90, 210, 330];
export const clipSeconds = 20;
export const windowMinutes = 15;

export const labels = {
  breath: '听到可辨的呼吸声',
  snore: '听到疑似鼾声',
  quiet: '片段内未听到可辨的呼吸声或鼾声',
  noise: '背景声较明显，这段无法判断',
  missed: '窗口内未取得可用片段',
  interrupted: '录音曾中断，窗口结束前未取得完整片段',
  unobserved: '未收到可用的入睡提示，这个时段跳过',
  stopped: '用户结束记录，这个窗口未采集',
};

export function validatePlan(values) {
  if (!Array.isArray(values) || values.length < 1 || values.length > 5) {
    throw new Error('请设置 1 到 5 个取样时段。');
  }
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.some((n, i) => !Number.isInteger(n) || n < 15 || n > 570 || (i && n - sorted[i - 1] < 30))) {
    throw new Error('每个时段须在开始后 15–570 分钟，两个时段至少相隔 30 分钟。');
  }
  return sorted;
}

function minuteOfDay(clock) {
  if (typeof clock !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(clock)) {
    throw new Error('请填写完整的时间。');
  }
  const [hour, minute] = clock.split(':').map(Number);
  return hour * 60 + minute;
}

export function offsetClocks(clock, offsets) {
  const start = minuteOfDay(clock);
  return offsets.map(offset => {
    const value = (start + offset) % 1440;
    return [Math.floor(value / 60), value % 60].map(n => String(n).padStart(2, '0')).join(':');
  });
}

export function offsetsFromClocks(clock, centers) {
  const start = minuteOfDay(clock);
  return validatePlan(centers.map(center => (minuteOfDay(center) - start + 1440) % 1440));
}

export function createSession(plan, startMs) {
  return {
    windows: validatePlan(plan).map((minute, i) => ({
      id: 'w' + (i + 1), minute, start: startMs + (minute - windowMinutes) * 60000,
      end: startMs + (minute + windowMinutes) * 60000, interrupted: false, outcome: null,
    })),
    active: null, paused: false, ended: false,
  };
}

export function advance(session, now, sleepState, event = 'tick', observed = null) {
  if (session.ended) return session;
  const next = structuredClone(session);

  if (next.active && (event === 'pause' || event === 'end' || sleepState !== 'likelyAsleep')) {
    next.windows.find(w => w.id === next.active.id).interrupted = true;
    next.active = null;
  }
  if (event === 'pause') next.paused = true;
  if (event === 'resume') next.paused = false;
  const current = next.windows.find(w => !w.outcome && w.start <= now && now < w.end);
  if (current && sleepState === 'likelyAsleep') current.seenSleep = true;

  if (next.active && event === 'completed') {
    const window = next.windows.find(w => w.id === next.active.id);
    if (now >= next.active.start + clipSeconds * 1000 && now <= window.end &&
        ['breath', 'snore', 'quiet', 'noise'].includes(observed)) {
      window.outcome = observed;
      window.capturedAt = next.active.start;
      next.active = null;
    }
  }

  for (const window of next.windows) {
    if (window.outcome) continue;
    if (now >= window.end || event === 'end') {
      if (next.active?.id === window.id) {
        window.interrupted = true;
        next.active = null;
      }
      window.outcome = window.interrupted ? 'interrupted' : event === 'end' && now < window.end
        ? 'stopped' : window.seenSleep ? 'missed' : 'unobserved';
    }
  }
  next.ended = event === 'end' || next.windows.every(w => w.outcome !== null);
  if (next.ended || next.paused || next.active || event === 'completed') return next;
  const available = next.windows.find(w => !w.outcome && w.start <= now && now + clipSeconds * 1000 <= w.end);
  if (available && sleepState === 'likelyAsleep') {
    next.active = {id: available.id, start: now};
  }
  return next;
}
