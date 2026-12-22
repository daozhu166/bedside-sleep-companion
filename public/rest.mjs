const tracks = {
  bedtime: './audio/sleep-onset.wav',
  resleep: './audio/sleep-wake.wav',
  meditation: './audio/sleep-music.wav',
  sheep: './audio/count-sheep.wav',
};

const guideNames = {bedtime: '睡前放松', resleep: '轻声陪伴', meditation: '静坐音乐', sheep: '轻轻数羊'};
const wakeChoices = ['resleep', 'meditation', 'sheep'];
const minutesChoices = ['10', '15', '20', '30'];

function clockText(remaining) {
  const seconds = Math.ceil(Math.max(0, remaining) / 1000);
  return [Math.floor(seconds / 60), seconds % 60].map(value => String(value).padStart(2, '0')).join(':');
}

// Prefer shared key, then fourth/fifth or third. Avoid repeating any track for a full pass.
export function sequence(first,random=Math.random) {
  const keys=[45,48,46,50,47,49,50,47,48,46,45,51,44,48,47,45,49,46,49,45,48,46,50,47,45,48,46,50,47,49,46,50,47,49,45,48,47,49,45,48,46,50,45,48,46,50,47,49,46,50,47,49,45,48,47,49,45,48,46,50];
  const order=[first];
  const affinity=[0,10,6,3,3,2,8,2,3,3,6,10];
  while(order.length<keys.length) {
    let best=Infinity, chosen;
    keys.forEach((key,i)=>{
      if(order.includes(i)) return;
      const score=affinity[Math.abs(keys[order.at(-1)]-key)]+random()*1.8;
      if(score<best){best=score;chosen=i;}
    });
    order.push(chosen);
  }
  return order;
}

export function initRest({beforeAudio, load, save}) {
  const el = id => document.getElementById(id);
  const controls = {
    minutes: el('nap-minutes'),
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
    clearLayers();
    audio.loop = track === 'meditation';
    audio.volume = track === 'meditation' ? 0.18 : 0.32;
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

  const music = el('nap-music'), guide = el('nap-guide'), alarm = el('nap-wake');
  const bed = el('nap-bed'), speech = el('nap-speech'), rise = el('nap-rise');
  const genres = ["轻柔琴键","温暖木弦","云海长音","自然声景","海岸微风","原野木琴","水晶泛音","旅途低鸣","山间笛韵","静谧琴房"];
  const titles = ["湖边来信","午后微光","玻璃雨滴","窗台月影","庭院深处","白色琴房","松间小径","纸船慢行","木屋灯火","山谷回音","旧时庭院","弦上星光","夜航云海","远山薄雾","极光漫步","星河浮岛","蓝色时刻","月面漂流","浅湾潮汐","微雨落叶","竹林听风","溪流过石","雪夜炉边","雨后海岸","晨雾码头","南岸白帆","星光搁浅","沙滩足迹","灯塔以北","日落之前","风吹麦田","山谷里的家","木窗小调","叶间碎光","斜阳小径","长椅与猫","冰湖回声","雪融时分","蓝色玻璃","极夜微光","透明海湾","远方的雪","云端车站","月台灯影","山间慢车","夜行列车","车窗的雨","归途晚霞","空山回响","青苔石阶","西窗晚风","竹影深深","溪畔停舟","静夜远钟","午睡时分","风里的信","空白画纸","旧书页","第七朵云","回到花园"];
  const guides = ["松开身体","放下工作","自在呼吸","湖边漫游","旅途暂歇","放松双眼","放下对话","檐下听雨","聆听留白","松林散步","午后光影","掌心温度","无人声"];
  const alarms = ["晨光琴键","晴日木铃","远岸竖琴","春晓风铃"];
  genres.forEach((label,i)=>{
    const group = document.createElement('optgroup');
    group.label = label;
    titles.slice(i*6,i*6+6).forEach((name,j)=>group.append(new Option(name,i*6+j)));
    music.append(group);
  });
  music.add(new Option('无音乐',60));
  guides.forEach((name,i)=>guide.add(new Option(name,i)));
  alarms.forEach((name,i)=>alarm.add(new Option(name,i)));
  function select(input, value, fallback) {
    input.value = value;
    if (input.selectedIndex < 0) input.value = fallback;
  }
  const old = preference.content;
  select(music,!preference.v14 && preference.music==='24'?60:preference.music,old==='quiet'?60:old==='soundscape'?18:0);
  select(guide,!preference.v14 && preference.guide==='4'?12:preference.guide,old && old!=='course'?12:0);
  select(alarm,preference.alarm,0);
  let speaker = preference.speaker==='m'?'m':'f';
  const rotate = el('nap-rotate');
  rotate.checked = Boolean(preference.rotate);
  rise.checked = preference.rise ?? true;
  bed.value = preference.bed ?? 25;
  speech.value = preference.speech ?? 46;
  const hasMusic = ()=>music.value!=='60';
  const hasGuide = ()=>guide.value!=='12';
  const files = {
    music:()=>'music-'+String(Number(music.value)+1).padStart(2,'0'),
    guide:()=>'guide-'+speaker+guide.value,
    wake:()=>'wake-'+(Number(alarm.value)+1),
    rise:()=>'rise-'+speaker,
  };
  const layers = {music:new Audio(),guide:new Audio(),next:new Audio()};
  function blend(gain,left) {
    const a=layers.music, b=layers.next;
    a.volume=gain;
    if(!nap.order || nap.muted || nap.demo) return;
    const seconds=a.duration-a.currentTime;
    if(!Number.isFinite(seconds)) return;
    if(seconds<24 && !b.getAttribute('src') && left>seconds*1000){
      const i=nap.order[0];
      b.volume=0;
      b.preload='auto';
      b.src='./audio/nap/music-'+String(i+1).padStart(2,'0')+'.mp3';
    }
    if(seconds>9 || !b.getAttribute('src')) return;
    if(!nap.joining) {
      nap.joining=true;
      b.play().catch(()=>{ if(nap && nap.state==='counting' && !nap.muted)
        controls.status.textContent='续播受限，倒计时和唤醒仍保留。'; });
    }
    const fraction=clamp(Math.min(9-seconds,b.currentTime)/9);
    a.volume=gain*Math.cos(fraction*Math.PI/2);
    b.volume=gain*Math.sin(fraction*Math.PI/2);
    if(seconds<.12 && b.currentTime>0){
      a.pause();a.removeAttribute('src');a.load();
      layers.next=a;layers.music=b;
      nap.current=nap.order.shift();
      if(!nap.order.length) nap.order=sequence(nap.current).slice(1);
      nap.joining=false;
      renderNap();
    }
  }
  const previews = [...document.querySelectorAll('[data-listen]')];
  let preview, previewTimer;
  function clearLayers() {
    clearTimeout(previewTimer);
    preview = null;
    for (const btn of previews) btn.setAttribute('aria-pressed','false');
    for (const layer of Object.values(layers)) {
      layer.pause();
      layer.removeAttribute('src');
      layer.load();
    }
  }
  function playLayer(type, volume, loop=false) {
    const player = layers[type==='guide'||type==='rise'?'guide':'music'];
    player.src = './audio/nap/'+files[type]()+'.mp3';
    player.loop = loop;
    player.volume = volume;
    const source = player.src;
    player.play().catch(err=>{
      if (err.name==='AbortError' || player.src!==source) return;
      controls.status.textContent = nap?.state==='ringing'?'时间到，浏览器无法播放提醒。':'音频无法播放，请检查网络和浏览器权限。';
      if (type==='wake') navigator.vibrate?.([300,500,400]);
      if (preview) clearLayers();
    });
  }
  for(const btn of previews) btn.onclick=()=>{
    if(nap) return;
    const same = preview===btn;
    clearLayers();
    if (same) return;
    beforeAudio();
    stopAudio();
    preview=btn;
    btn.setAttribute('aria-pressed','true');
    const type=btn.dataset.listen;
    playLayer(type, type==='music'?bed.value/100:type==='guide'?speech.value/100:.55);
    previewTimer=setTimeout(clearLayers,12000);
  };
  function renderNap() {
    const ringing = nap?.state==='ringing';
    const deadline = nap?.deadline ?? wakeTime();
    const wake = new Date(deadline).toTimeString().slice(0,5);
    const valid = deadline-Date.now()<=10800000;
    for(const item of controls.minutes.children) item.setAttribute('aria-pressed',!at.value && item.value===minutes);
    for(const item of el('nap-voices').children) item.setAttribute('aria-pressed',item.value===speaker);
    el('nap-voices').hidden=!hasGuide();
    rotate.parentElement.hidden=!hasMusic();
    el('nap-options').disabled=el('nap-options').hidden=Boolean(nap);
    el('nap-device').parentElement.classList.toggle('active',Boolean(nap));
    for (const btn of previews) btn.disabled=({music:!hasMusic(),guide:!hasGuide(),wake:buzz.checked})[btn.dataset.listen];
    rise.parentElement.hidden=!hasGuide() || buzz.checked;
    alarm.disabled=buzz.checked;
    const wakeName=buzz.checked?'仅振动':alarms[alarm.value];
    el('nap-wake-label').textContent='怎样醒来  ·  '+wakeName;
    el('nap-mix').hidden=ringing || Boolean(nap?.muted);
    bed.parentElement.hidden=!hasMusic();
    speech.parentElement.hidden=!hasGuide() || Boolean(nap?.quick);
    for(const slider of [bed,speech]) slider.nextElementSibling.textContent=slider.value+'%';
    el('nap-caption').textContent=ringing?'该醒来啦':nap?'安静休息':'预计叫醒时间';
    controls.clock.textContent=nap?clockText(deadline-Date.now()):wake;
    const summary=[hasMusic() && titles[nap?.current??music.value],hasGuide() && !nap?.quick && guides[guide.value]].filter(Boolean).join(' · ');
    el('nap-summary').textContent=!valid?'请选择未来 3 小时内的时间':ringing?wakeName:
      (nap?wake+' 叫醒':at.value?'按时叫醒':minutes+' 分钟')+' · '+(nap?.muted?'已静音':summary||'安静计时');
    controls.moon.hidden=el('nap-sample').hidden=Boolean(nap);
    el('nap-skip').hidden=!nap?.sample||ringing;
    controls.moon.disabled=!valid;
    controls.end.hidden=!nap;
    el('nap-more').hidden=!nap || nap.demo || Boolean(at.value) || deadline-Date.now()>10500000;
    el('nap-mute').hidden=!nap || ringing || !summary || nap.muted;
    controls.end.textContent=ringing?'我醒了，停止提醒':'结束小憩';
    controls.device.classList.toggle('ringing',ringing);
  }
  function finishNap(message) {
    clearTimeout(tickTimer);
    if (!nap.demo) {
      at.value='';
      const i=Number(music.value);
      if(rotate.checked && hasMusic()) music.value=i-i%6+(i+1)%6;
    }
    navigator.vibrate?.(0);
    nap=null;
    clearLayers();
    remember();
    controls.status.textContent=message;
    controls.moon.focus();
  }
  const clamp=value=>Math.max(0,Math.min(1,value));
  function updateClock() {
    clearTimeout(tickTimer);
    if (!nap) { renderNap(); return; }
    const now=Date.now(), left=nap.deadline-now;
    if (left>0 && nap.state!=='ringing') {
      const age=now-nap.start;
      const fade=clamp(left/(nap.demo?5000:18000));
      const talking=nap.guided && !layers.guide.ended && !nap.muted;
      const lift=clamp((age-(nap.sample?31000:77000))/4500);
      blend(bed.value/100*clamp(age/2800)*fade*(talking ? .58+.42*lift:1),left);
      layers.guide.volume=speech.value/100*clamp(left/3000);
      el('nap-caption').textContent=fade<1 && hasMusic() && !nap.muted?'音乐渐弱':talking?'放松引导':'安静休息';
      controls.clock.textContent=clockText(left);
    } else {
      if(nap.state!=='ringing') {
        clearLayers();
        beforeAudio();
        nap.state='ringing';
        nap.wakeStart=now;
        controls.status.textContent='小憩时间到了。';
        if (!buzz.checked) playLayer('wake',.7);
        renderNap();
      }
      const elapsed=now-nap.wakeStart;
      if(elapsed>=(nap.sample?20000:30000)) {finishNap('本次小憩已结束。');return;}
      if (!buzz.checked) layers.music.volume=.7*clamp(((nap.sample?20000:30000)-elapsed)/1300);
      if(!buzz.checked && elapsed>=6000 && !nap.spoke && hasGuide() && rise.checked && speech.value>0) {
        nap.spoke=true;
        playLayer('rise',speech.value/100);
      }
      if(!nap.buzzed && (buzz.checked || elapsed>=11000)){
        nap.buzzed=true;
        const ok=navigator.vibrate?.([280,500,400,1800,450]);
        if(!ok && buzz.checked) controls.status.textContent='时间到，浏览器未能振动。';
      }
    }
    tickTimer=setTimeout(updateClock,100);
  }
  function startNap(mode) {
    if (nap) return;
    const start=Date.now(), sample=mode==='sample',quick=mode==='quick';
    const deadline=sample?start+40000:quick?start+10000:wakeTime();
    if (deadline-start>10800000) { renderNap(); return; }
    beforeAudio();
    stopAudio();
    clearLayers();
    const guided=hasGuide() && !quick && deadline-start>=20000;
    nap={state:'counting',deadline,start,demo:quick||sample,sample,quick,guided};
    controls.guideStatus.textContent=controls.bedtimeStatus.textContent='';
    controls.status.textContent=sample?'40 秒放松 · 20 秒唤醒':quick?'10 秒后开始提醒':'';
    if(hasMusic()){
      nap.order=sequence(Number(music.value)).slice(1);
      playLayer('music',0);
    }
    if (!buzz.checked) {
      const wakeCache=new Audio('./audio/nap/'+files.wake()+'.mp3');
      wakeCache.preload='auto';
      nap.wakeCache=wakeCache;
    }
    if(guided) playLayer('guide',speech.value/100);
    renderNap();
    updateClock();
    controls.device.scrollIntoView({block:'nearest'});
  }

  audio.addEventListener('ended', () => {
    if (!audio.ended || !playback) return;
    const track = stopAudio();
    if (Object.hasOwn(guideNames, track)) guideStatus(track).textContent = '播放已结束。';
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
  controls.demo.addEventListener('click',()=>startNap('quick'));
  el('nap-sample').onclick=()=>startNap('sample');
  el('nap-skip').onclick=()=>{nap.deadline=Date.now();updateClock();};
  controls.end.addEventListener('click',()=>finishNap('小憩已结束。'));
  el('nap-mute').addEventListener('click',()=>{
    clearLayers();
    nap.muted = true;
    renderNap();
  });
  el('nap-more').addEventListener('click',()=>{
    if (nap.state === 'ringing') {
      clearLayers();
      nap.spoke=nap.buzzed=false;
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
    if(preview) clearLayers();
    save('nap-preference',{v14:true,minutes,speaker,music:music.value,guide:guide.value,alarm:alarm.value,
      buzz:buzz.checked, rotate:rotate.checked, rise:rise.checked, bed:bed.value, speech:speech.value});
    if(!nap) controls.status.textContent='';
    renderNap();
  }
  for (const item of controls.minutes.children) item.onclick=()=>{ minutes=item.value; at.value=''; remember(); };
  for(const item of el('nap-voices').children) item.onclick=()=>{ speaker=item.value; remember(); };
  for(const input of [music,guide,alarm,rise,buzz,at,rotate]) input.onchange=remember;
  bed.oninput=speech.oninput=remember;
  setInterval(()=>{ if(!nap) renderNap(); },10000);
  document.addEventListener('visibilitychange', updateClock);
  window.addEventListener('pageshow', updateClock);
  renderNap();
  return {
    interruptPlayback() {
      if (preview || nap) clearLayers();
      if (nap) {
        nap.muted=true;
        if(nap.state==='ringing') nap.spoke=true;
        controls.status.textContent='休息音频已停止，计时继续。';
        renderNap();
      }
      if (!playback) return;
      const track = stopAudio();
      if (Object.hasOwn(guideNames, track)) guideStatus(track).textContent = '播放已停止。';
      if (nap?.state === 'counting') controls.status.textContent = '休息音频已停止，倒计时继续。';
    },
  };
}
