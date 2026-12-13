const tracks = {
  bedtime: './audio/sleep-onset.wav',
  resleep: './audio/sleep-wake.wav',
  meditation: './audio/sleep-music.wav',
  sheep: './audio/count-sheep.wav',
  soundscape: './audio/soundscape.wav',
  course: './audio/nap-course.wav',
  alert: './audio/nap-alert.wav',
};

const guideNames = {bedtime: '睡前放松', resleep: '轻声陪伴', meditation: '静坐音乐', sheep: '轻轻数羊'};
const wakeChoices = ['resleep', 'meditation', 'sheep'];
const minutesChoices = ['10', '20', '30'];
const contentChoices = ['soundscape', 'course', 'quiet'];

function clockText(remaining) {
  const seconds = Math.ceil(Math.max(0, remaining) / 1000);
  return [Math.floor(seconds / 60), seconds % 60].map(value => String(value).padStart(2, '0')).join(':');
}

export function initRest({beforeAudio, load, save}) {
  const el = id => document.getElementById(id);
  const controls = {
    minutes: el('nap-minutes'),
    content: el('nap-content'),
    demo: el('nap-demo'),
    end: el('nap-end'),
    moon: el('moon-button'),
    clock: el('nap-clock'),
    device: el('nap-device'),
    status: el('nap-status'),
    guideStop: el('rest-stop'),
    guideStatus: el('guide-status'),
    bedtimeStop: el('bedtime-stop'),
    bedtimeStatus: el('bedtime-status'),
    guidePreference: el('guide-preference'),
  };
  const guideButtons = [...document.querySelectorAll('[data-guide]')];
  const wakePreference = load('wake-preference', 'resleep');
  if (wakeChoices.includes(wakePreference)) controls.guidePreference.value = wakePreference;
  const preference = load('nap-preference', {});
  if (minutesChoices.includes(preference.minutes)) controls.minutes.value = preference.minutes;
  if (contentChoices.includes(preference.content)) controls.content.value = preference.content;

  const audio = new Audio();
  let playback = null;
  let nap = null;
  let tickTimer;
  let musicTimer;

  function guideStatus(track) {
    return track === 'bedtime' ? controls.bedtimeStatus : controls.guideStatus;
  }

  function syncGuides(track) {
    controls.guideStop.hidden = !wakeChoices.includes(track);
    controls.bedtimeStop.hidden = track !== 'bedtime';
    for (const control of guideButtons) {
      const active = control.dataset.guide === track;
      control.setAttribute('aria-pressed', String(active));
      control.querySelector('.tile-play').textContent = active ? '■' : '▶';
    }
  }

  function stopAudio() {
    const previous = playback?.track;
    playback = null;
    clearInterval(musicTimer);
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    syncGuides();
    return previous;
  }

  function playTrack(track, onError) {
    beforeAudio();
    stopAudio();
    const current = {track};
    playback = current;
    audio.src = tracks[track];
    audio.loop = track === 'soundscape' || track === 'meditation';
    audio.volume = track === 'meditation' ? 0.18 : audio.loop ? 0.25 : track === 'alert' ? 0.45 : 0.32;
    audio.play().catch(() => {
      if (playback !== current) return;
      stopAudio();
      onError();
    });
  }

  function playGuide(track) {
    if (nap) {
      guideStatus(track).textContent = '请先结束当前小息。';
      return;
    }
    if (playback?.track === track) return;
    controls.guideStatus.textContent = '';
    controls.bedtimeStatus.textContent = '';
    const status = guideStatus(track);
    playTrack(track, () => { status.textContent = '音频暂时无法播放，请再试一次。'; });
    syncGuides(track);
    status.textContent = '正在播放「' + guideNames[track] + '」。';
    if (track === 'meditation') {
      const deadline = Date.now() + 5 * 60000;
      musicTimer = setInterval(() => {
        const remaining = deadline - Date.now();
        if (remaining <= 0) {
          stopAudio();
          status.textContent = '播放已结束。';
        } else if (remaining < 10000) {
          audio.volume = 0.18 * remaining / 10000;
        }
      }, 175);
    }
  }

  function stopGuide(focus) {
    const track = stopAudio();
    guideStatus(track).textContent = '已停止播放。';
    focus.focus();
  }

  function renderNap() {
    const active = nap?.state === 'counting';
    const ringing = nap?.state === 'ringing';
    controls.minutes.disabled = Boolean(nap);
    controls.content.disabled = Boolean(nap);
    controls.demo.hidden = Boolean(nap);
    controls.end.hidden = !nap;
    controls.end.textContent = ringing ? '停止提醒' : '结束小憩';
    controls.clock.hidden = !nap;
    controls.device.classList.toggle('ringing', ringing);
    controls.moon.setAttribute('aria-label', ringing ? '月牙键，停止提醒' : active ?
      '月牙键，小憩计时中' : '月牙键，开始小憩');
  }

  function finishNap(message) {
    if (!nap) return;
    clearTimeout(tickTimer);
    nap = null;
    stopAudio();
    renderNap();
    controls.status.textContent = message;
    controls.moon.focus();
  }

  function updateClock() {
    clearTimeout(tickTimer);
    if (nap?.state !== 'counting') return;
    const remaining = nap.deadline - Date.now();
    const text = clockText(remaining);
    if (controls.clock.textContent !== text) controls.clock.textContent = text;
    if (remaining > 0) {
      tickTimer = setTimeout(updateClock, Math.min(250, remaining));
      return;
    }

    nap.state = 'ringing';
    renderNap();
    controls.status.textContent = '时间到。主机振动演示，正在播放到点提醒。';
    playTrack('alert', () => {
      controls.status.textContent = '时间到。主机振动演示，浏览器未能播放提醒音。';
    });
  }

  function startNap(demo) {
    if (nap) return;
    const {value: minutes} = controls.minutes;
    const {value: content} = controls.content;
    if (!minutesChoices.includes(minutes) || !contentChoices.includes(content)) return;
    const duration = demo ? 10000 : Number(minutes) * 60000;
    nap = {state: 'counting', deadline: Date.now() + duration};
    controls.guideStatus.textContent = '';
    controls.bedtimeStatus.textContent = '';
    renderNap();
    controls.status.textContent = demo ? '正在演示 10 秒倒计时。' : '已开始 ' + minutes + ' 分钟小憩。';
    if (content === 'quiet') {
      stopAudio();
    } else {
      playTrack(content, () => { controls.status.textContent = '内容暂时无法播放，倒计时继续。'; });
    }
    updateClock();
  }

  audio.addEventListener('ended', () => {
    if (!audio.ended || !playback) return;
    const track = stopAudio();
    if (Object.hasOwn(guideNames, track)) guideStatus(track).textContent = '播放已结束。';
    if (track === 'course' && nap?.state === 'counting') controls.status.textContent = '短课已结束，计时继续。';
    if (track === 'alert' && nap?.state === 'ringing') controls.status.textContent = '小憩时间到了。';
  });
  el('rest-bedtime').addEventListener('click', () => playGuide('bedtime'));
  el('rest-resleep').addEventListener('click', () => playGuide(controls.guidePreference.value));
  controls.guidePreference.addEventListener('change', () => save('wake-preference', controls.guidePreference.value));
  for (const control of guideButtons) {
    control.addEventListener('click', () => {
      const track = control.dataset.guide;
      if (playback?.track === track) stopGuide(control);
      else playGuide(track);
    });
  }
  controls.guideStop.addEventListener('click', () => stopGuide(el('rest-resleep')));
  controls.bedtimeStop.addEventListener('click', () => stopGuide(el('rest-bedtime')));
  controls.moon.addEventListener('click', () => {
    if (nap?.state === 'ringing') finishNap('提醒已停止。');
    else if (!nap) startNap(false);
  });
  controls.demo.addEventListener('click', () => startNap(true));
  controls.end.addEventListener('click', () => finishNap(nap?.state === 'ringing' ? '提醒已停止。' : '小憩已结束。'));
  for (const control of [controls.minutes, controls.content]) {
    control.addEventListener('change', () => save('nap-preference', {
      minutes: controls.minutes.value, content: controls.content.value,
    }));
  }
  document.addEventListener('visibilitychange', updateClock);
  window.addEventListener('pageshow', updateClock);
  renderNap();
  return {
    interruptPlayback() {
      if (!playback) return;
      const track = stopAudio();
      if (Object.hasOwn(guideNames, track)) guideStatus(track).textContent = '播放已停止。';
      if (nap?.state === 'counting') controls.status.textContent = '休息音频已停止，倒计时继续。';
    },
  };
}
