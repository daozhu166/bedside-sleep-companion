function openNotebook() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('bedside-dreams', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('voice');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function voiceStorage(mode, work) {
  const database = await openNotebook();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction('voice', mode);
      const request = work(transaction.objectStore('voice'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export function initDreamVoice(beforeAudio, changed) {
  const el = id => document.getElementById(id);
  const record = el('dream-record');
  const list = el('dream-voice');
  const status = el('dream-voice-status');
  let key, active, busy = false, clips = [], urls = [];
  let ticker;

  function pausePlayback() {
    for (const audio of list.querySelectorAll('audio')) audio.pause();
  }

  function render() {
    pausePlayback();
    urls.forEach(url => URL.revokeObjectURL(url));
    urls = [];
    list.replaceChildren();
    record.textContent = clips.length ? '补录一段' : '录下原声';
    clips.forEach((entry,index) => {
      const row = document.createElement('div');
      row.className = 'voice-entry';
      const audio = document.createElement('audio');
      audio.controls = true;
      audio.preload = 'metadata';
      audio.src = URL.createObjectURL(entry.blob);
      urls.push(audio.src);
      audio.onplay = () => {
        beforeAudio();
        for (const other of list.querySelectorAll('audio')) if (other !== audio) other.pause();
      };
      const remove = document.createElement('button');
      remove.className = 'button outline';
      remove.textContent = '删除此段';
      remove.onclick = async () => {
        if (active || busy || !confirm('删除这段原声？')) return;
        const remaining = clips.filter(item => item !== entry);
        await saveClips(remaining,'已删除这段原声。');
      };
      row.append('原声 '+(index+1)+' · '+new Date(entry.createdAt).toTimeString().slice(0,5),audio,remove);
      list.append(row);
    });
  }

  async function saveClips(entries,message) {
    busy = true;
    record.disabled = true;
    try {
      await voiceStorage('readwrite',store => store.put(entries,key));
      clips = entries;
      changed(clips.length);
      status.textContent = message;
      render();
    } catch {
      status.textContent = '无法写入浏览器，请检查可用空间。';
      if (entries.length>clips.length) {
        const link=document.createElement('a');
        link.href=URL.createObjectURL(entries.at(-1).blob);
        link.download='梦记原声.'+(entries.at(-1).blob.type.includes('mp4')?'mp4':'webm');
        link.textContent='下载刚录的原声';
        status.append(link);
      }
    } finally {
      busy = false;
      record.disabled = false;
    }
  }

  async function open(id) {
    key=id;
    busy=true;
    record.disabled=true;
    clips=[];
    render();
    status.textContent = '原声只保存在当前浏览器，可以分段补录。';
    try {
      const saved = await voiceStorage('readonly',store => store.get(id));
      clips = Array.isArray(saved)?saved:saved?[saved]:[];
      render();
      if(clips.length) changed(clips.length);
    } catch {
      status.textContent = '无法读取本机录音，请先用文字记录。';
      busy=false;
      return;
    }
    busy=false;
    record.disabled=false;
  }

  function stop() {
    if (active?.state !== 'recording') return;
    record.disabled=true;
    active.stop();
    active.stream.getTracks().forEach(track => track.stop());
  }
  record.onclick = async () => {
    if (active) { stop(); return; }
    if (busy) return;
    let stream;
    busy=true;
    record.disabled=true;
    try {
      stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(el('dream').hidden){stream.getTracks().forEach(track=>track.stop());return;}
      beforeAudio();
      pausePlayback();
      const recorder=new MediaRecorder(stream);
      const createdAt=Date.now();
      const chunks=[];
      recorder.ondataavailable=e=>{ if(e.data.size) chunks.push(e.data); };
      recorder.onstop=async ()=>{
        clearInterval(ticker);
        stream.getTracks().forEach(track=>track.stop());
        active=null;
        record.classList.remove('recording');
        render();
        if (!chunks.length) {
          status.textContent='录音太短，请再试一次。';
          record.disabled=false;
          return;
        }
        const blob=new Blob(chunks,{type:recorder.mimeType});
        await saveClips([...clips,{blob,createdAt}],'原声已保存，可以接着说。');
      };
      recorder.start();
      active=recorder;
      record.classList.add('recording');
      const tick=()=>{
        const seconds=Math.floor((Date.now()-createdAt)/1000);
        record.textContent='停止并保存  ·  '+seconds+' 秒';
        if(seconds>=180) stop();
      };
      tick();
      ticker=setInterval(tick,500);
      status.textContent='正在听，每段最多 3 分钟。';
    } catch {
      stream?.getTracks().forEach(track=>track.stop());
      status.textContent='麦克风不可用，请允许录音或写下梦境。';
    } finally {busy=false;record.disabled=false;}
  };
  return {
    pausePlayback,open,
    canSwitch(){
      if(!busy && !active) return true;
      status.textContent='请先停止录音并等待保存。';
      return false;
    },
    async clearIds(ids){
      if(ids.length)await voiceStorage('readwrite',store=>ids.map(id=>store.delete(id)).at(-1));
    },
    async erase(){
      busy=true;
      try {await voiceStorage('readwrite',store=>store.delete(key));}
      finally {busy=false;}
    },
    closeCapture(){stop();pausePlayback();},
  };
}
