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
const minutesChoices = ['10', '15', '20', '30'];
const contentChoices = ['soundscape', 'course', 'quiet', 'meditation'];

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
  let minutes = minutesChoices.includes(preference.minutes) ? preference.minutes : '20';
  let content = contentChoices.includes(preference.content) ? preference.content : 'soundscape';
  const at = el('nap-at');
  const buzz = el('buzz-only');
  buzz.disabled = !navigator.vibrate;
  buzz.checked = !buzz.disabled && preference.buzz;
  if (buzz.disabled) buzz.parentNode.append('（浏览器不支持）');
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
      guideStatus(track).textContent = '请先结束当前小憩。';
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

  function wakeTime() {
    const now = new Date();
    if (!at.value) return now.getTime() + Number(minutes) * 60000;
    const [h,m] = at.value.split(':').map(Number);
    const target = new Date(now);
    target.setHours(h,m,0,0);
    if (target <= now) target.setDate(target.getDate()+1);
    return target.getTime();
  }

  function renderNap() {
    const ringing = nap?.state === 'ringing';
    const deadline = nap?.deadline ?? wakeTime();
    const wake = new Date(deadline).toTimeString().slice(0,5);
    const valid = deadline - Date.now() <= 10800000;
    for (const item of controls.minutes.children) item.setAttribute('aria-pressed', !at.value && item.value === minutes);
    for (const item of controls.content.children) item.setAttribute('aria-pressed', item.value === content);
    el('nap-options').disabled = Boolean(nap);
    el('nap-caption').textContent = ringing ? '该醒来啦' : nap ? '剩余时间' : '预计叫醒时间';
    controls.clock.textContent = nap ? clockText(deadline-Date.now()) : wake;
    const track = controls.content.querySelector('[aria-pressed=true]').textContent;
    el('nap-summary').textContent = !valid ? '请选择未来 3 小时内的时间' :
      (nap ? wake+' 叫醒' : at.value ? '按时叫醒' : minutes+' 分钟')+'  ·  '+(nap?.muted ? '已静音' : track)+'  ·  '+(buzz.checked?'仅振动':'铃声提醒');
    controls.moon.hidden = controls.demo.hidden = Boolean(nap);
    controls.moon.disabled = !valid;
    controls.end.hidden = !nap;
    el('nap-more').hidden = !nap || nap.demo || Boolean(at.value) || deadline-Date.now()>10500000;
    el('nap-mute').hidden = !nap || ringing || content === 'quiet' || nap.muted;
    controls.end.textContent = ringing ? '我醒了，停止提醒' : '结束小憩';
    controls.device.classList.toggle('ringing',ringing);
  }

  function finishNap(message) {
    clearTimeout(tickTimer);
    if (!nap.demo) at.value = '';
    if (navigator.vibrate) navigator.vibrate(0);
    nap = null;
    stopAudio();
    renderNap();
    controls.status.textContent = message;
    controls.moon.focus();
  }

  function updateClock() {
    clearTimeout(tickTimer);
    if (!nap) { renderNap(); return; }
    if (nap.state === 'ringing') {
      tickTimer = setTimeout(() => finishNap('本次小憩已结束。'), Math.max(0,nap.stopAt-Date.now()));
      return;
    }
    const remaining = nap.deadline - Date.now();
    controls.clock.textContent = clockText(remaining);
    if (remaining > 0) {
      tickTimer = setTimeout(updateClock,Math.min(250,remaining));
      return;
    }
    nap.state = 'ringing';
    nap.stopAt = Date.now()+20000;
    stopAudio();
    renderNap();
    const vibrating = navigator.vibrate?.([350,250,450,800,400]);
    controls.status.textContent = '小憩时间到了。';
    if (buzz.checked && !vibrating) controls.status.textContent = '时间到，浏览器未能振动。';
    if (!buzz.checked) {
      playTrack('alert', () => { controls.status.textContent = '时间到，浏览器无法播放铃声。'; });
      audio.loop = true;
    }
    updateClock();
  }

  function startNap(demo) {
    if (nap) return;
    const deadline = demo ? Date.now()+10000 : wakeTime();
    if (deadline-Date.now()>10800000) {renderNap();return;}
    nap = {state:'counting',deadline,demo};
    controls.guideStatus.textContent = controls.bedtimeStatus.textContent = '';
    controls.status.textContent = demo ? '正在体验 10 秒提醒' : '';
    stopAudio();
    renderNap();
    if (content !== 'quiet') {
      playTrack(content, () => { controls.status.textContent = '音频暂时无法播放，计时继续。'; });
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
  controls.moon.addEventListener('click',()=>startNap(false));
  controls.demo.addEventListener('click',()=>startNap(true));
  controls.end.addEventListener('click',()=>finishNap('小憩已结束。'));
  el('nap-mute').addEventListener('click',()=>{
    stopAudio();
    nap.muted = true;
    renderNap();
  });
  el('nap-more').addEventListener('click',()=>{
    if (nap.state === 'ringing') {
      stopAudio();
      navigator.vibrate?.(0);
      nap.muted=true;
      nap.deadline=Date.now();
      nap.state='counting';
    }
    nap.deadline+=300000;
    controls.status.textContent='已延长 5 分钟';
    renderNap();
    updateClock();
  });
  function remember() {
    save('nap-preference',{minutes,content,buzz:buzz.checked});
    controls.status.textContent='';
    renderNap();
  }
  for (const item of controls.minutes.children) item.onclick=()=>{ minutes=item.value; at.value=''; remember(); };
  for (const item of controls.content.children) item.onclick=()=>{ content=item.value; remember(); };
  buzz.onchange=at.onchange=remember;
  setInterval(()=>{ if(!nap) renderNap(); },10000);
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
