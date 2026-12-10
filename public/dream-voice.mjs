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

export function initDreamVoice(beforeAudio) {
  const el = id => document.getElementById(id);
  const record = el('dream-record');
  const remove = el('dream-delete-voice');
  const player = el('dream-audio');
  const status = el('dream-voice-status');
  const recordedAt = el('dream-recorded-at');
  const date = new Intl.DateTimeFormat('zh-CN', {month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'});
  const key = 'current';
  let active = null;
  let voiceUrl = null;
  let permissionPending = false;
  let permissionVersion = 0;

  function showVoice(entry) {
    player.pause();
    if (voiceUrl) URL.revokeObjectURL(voiceUrl);
    voiceUrl = entry ? URL.createObjectURL(entry.blob) : null;
    if (voiceUrl) {
      player.src = voiceUrl;
    } else {
      player.removeAttribute('src');
      player.load();
    }
    recordedAt.textContent = entry ? date.format(entry.createdAt) : '';
    el('dream-voice').hidden = !entry;
    record.hidden = Boolean(entry);
  }

  function stop() {
    if (!active || active.recorder.state !== 'recording') return;
    record.disabled = true;
    active.recorder.stop();
    active.stream.getTracks().forEach(track => track.stop());
  }

  async function start() {
    if (permissionPending) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      status.textContent = '当前浏览器无法录音，可以直接写下梦的片段。';
      return;
    }
    const request = ++permissionVersion;
    let stream;
    permissionPending = true;
    record.disabled = true;
    status.textContent = '等待浏览器麦克风权限。';
    try {
      stream = await navigator.mediaDevices.getUserMedia({audio: true});
      if (request !== permissionVersion) return;
      beforeAudio();
      const recorder = new MediaRecorder(stream);
      const chunks = [];
      const createdAt = Date.now();
      const session = {recorder, stream, timer: null, failed: false};
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => { session.failed = true; };
      recorder.onstop = async () => {
        clearTimeout(session.timer);
        stream.getTracks().forEach(track => track.stop());
        active = null;
        record.textContent = '录一段梦话';
        try {
          if (session.failed || !chunks.length) {
            status.textContent = '没有录到可保存的声音，可以再试一次。';
            return;
          }
          const entry = {blob: new Blob(chunks, {type: recorder.mimeType}), createdAt};
          showVoice(entry);
          try {
            await voiceStorage('readwrite', store => store.put(entry, key));
            status.textContent = '已保存原声。可以回听，也可以把记得的片段写下来。';
          } catch {
            status.textContent = '已录音，但浏览器未能保存，原声仅在当前页面可回听。';
          }
        } finally {
          record.disabled = false;
        }
      };
      recorder.start();
      active = session;
      session.timer = setTimeout(stop, 120000);
      record.textContent = '停止并保存';
      status.textContent = '正在录音，最长 2 分钟。';
    } catch {
      if (request === permissionVersion) status.textContent = '未能打开麦克风，可以重试或直接写下片段。';
    } finally {
      if (!active && stream) stream.getTracks().forEach(track => track.stop());
      permissionPending = false;
      record.disabled = false;
    }
  }

  record.disabled = true;
  voiceStorage('readonly', store => store.get(key))
    .then(entry => { if (entry) showVoice(entry); })
    .catch(() => { status.textContent = '浏览器存储暂不可用。'; })
    .finally(() => { record.disabled = false; });

  record.addEventListener('click', () => {
    if (active) stop();
    else start();
  });
  remove.addEventListener('click', async () => {
    remove.disabled = true;
    try {
      await voiceStorage('readwrite', store => store.delete(key));
      showVoice(null);
      status.textContent = '已删除录音。';
      record.focus();
    } catch {
      status.textContent = '删除未完成，请重试。';
    } finally {
      remove.disabled = false;
    }
  });
  player.addEventListener('play', beforeAudio);

  return {
    pausePlayback() { player.pause(); },
    closeCapture() {
      if (permissionPending) {
        permissionVersion++;
        status.textContent = '录音已取消。';
      }
      stop();
      player.pause();
    },
  };
}
