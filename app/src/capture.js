// The capture screen: pick a source, connect it, take a shot, and the shot goes
// straight into the next empty slot of the template that is open in the editor.

const el = (id) => document.getElementById(id);

export function createCaptureView({ bridge, assignPhoto, getTemplate, getPhotos, setStatus }) {
  let sources = [];
  let session = null;
  let previewTimer = null;
  let busy = false;
  let stream = null;

  function nextEmptySlot() {
    const template = getTemplate();
    if (!template) return null;
    const photos = getPhotos();
    return template.slots.find((slot) => !photos[slot.id]) ?? template.slots[0] ?? null;
  }

  function setConnection(text, tone) {
    const pill = el('capture-connection');
    pill.textContent = text;
    pill.classList.toggle('on', tone === 'on');
    pill.classList.toggle('bad', tone === 'bad');
  }

  function renderSources(selectedId) {
    const select = el('capture-source');
    select.innerHTML = '';
    for (const source of sources) {
      const option = document.createElement('option');
      option.value = source.id;
      option.textContent = source.ready ? source.label : `${source.label} (needs setup)`;
      option.disabled = !source.ready;
      select.appendChild(option);
    }
    if (selectedId) select.value = selectedId;
    const current = sources.find((s) => s.id === select.value);
    el('capture-detail').textContent = current ? current.detail : '';
  }

  async function refresh() {
    const info = await bridge.captureSources();
    sources = info.sources ?? [];
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const video = devices.filter((d) => d.kind === 'videoinput');
      if (video.length > 0 && !sources.some((s) => s.id === 'webcam')) {
        sources.push({
          id: 'webcam',
          kind: 'webcam',
          label: video[0].label || 'Video input',
          detail: 'A webcam or capture card through the operating system video input. Lower quality than a tethered body: no full-resolution still and no exposure control.',
          route: 'webcam',
          step: 3,
          ready: true
        });
      }
    } catch {
      // No media device API, or permission denied: the list stays as it is.
    }
    const preferred = sources.find((s) => s.ready)?.id;
    renderSources(preferred);
    if (info.error) setStatus(info.error);
    const settings = await bridge.getSettings();
    if (settings.folderDir) el('capture-folder').value = settings.folderDir;
    if (settings.countdownSeconds !== undefined) el('capture-countdown-seconds').value = String(settings.countdownSeconds);
    return info;
  }

  async function start() {
    const sourceId = el('capture-source').value;
    if (!sourceId) return { ok: false, error: 'No source selected.' };
    setConnection('connecting', '');
    const result = await bridge.captureStart({
      sourceId,
      folderDir: el('capture-folder').value.trim() || undefined
    });
    if (result.ok) {
      session = result;
      setConnection(result.source?.label ? `connected: ${result.source.label}` : 'connected', 'on');
      el('capture-placeholder').textContent = result.status || 'Connected.';
      setStatus(result.status || 'Capture source connected');
      if (result.rendererDriven || result.source?.route === 'webcam') await openWebcam();
      else startPreview();
    } else {
      session = null;
      setConnection(result.error || 'not connected', 'bad');
      setStatus(result.error || 'Could not connect');
    }
    return result;
  }

  async function openWebcam() {
    stopWebcam();
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      const video = el('capture-video');
      video.srcObject = stream;
      video.hidden = false;
      el('capture-placeholder').hidden = true;
      el('capture-preview').hidden = true;
      await video.play().catch(() => {});
      const track = stream.getVideoTracks()[0];
      setStatus(`Video input: ${track?.label || 'default device'} (lower quality than a tethered body)`);
    } catch (error) {
      setConnection('no video input', 'bad');
      setStatus(`Could not open a video input: ${error.message}`);
    }
  }

  function stopWebcam() {
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
      stream = null;
    }
    const video = el('capture-video');
    if (video) {
      video.srcObject = null;
      video.hidden = true;
    }
  }

  function startPreview() {
    stopPreview();
    previewTimer = setInterval(async () => {
      const frame = await bridge.capturePreview();
      const img = el('capture-preview');
      if (frame?.dataUrl) {
        img.src = frame.dataUrl;
        img.hidden = false;
        el('capture-placeholder').hidden = true;
      }
    }, 1500);
  }

  function stopPreview() {
    if (previewTimer) clearInterval(previewTimer);
    previewTimer = null;
  }

  function countdown(seconds) {
    return new Promise((resolve) => {
      if (!seconds) {
        resolve();
        return;
      }
      const node = el('capture-countdown');
      let left = seconds;
      node.hidden = false;
      node.textContent = String(left);
      const timer = setInterval(() => {
        left -= 1;
        if (left <= 0) {
          clearInterval(timer);
          node.hidden = true;
          resolve();
          return;
        }
        node.textContent = String(left);
      }, 1000);
    });
  }

  async function shoot() {
    if (busy) return { ok: false, error: 'A shot is already running.' };
    busy = true;
    try {
      if (!session) {
        const started = await start();
        if (!started.ok) return started;
      }
      const seconds = Number(el('capture-countdown-seconds').value || 0);
      await countdown(seconds);
      const result = stream ? await shootWebcam() : await bridge.captureShoot();
      if (!result.ok) {
        setStatus(result.error || 'The shot failed');
        return result;
      }
      const slot = nextEmptySlot();
      if (slot && result.asset) {
        await assignPhoto(slot.id, result.asset);
        setStatus(`Shot ${result.name} went into slot ${slot.index + 1}`);
      } else {
        setStatus(`Shot ${result.name} saved, but the template has no free slot`);
      }
      addThumb(result.asset ?? { name: result.name, dataUrl: null });
      el('capture-shot-count').textContent = String(document.querySelectorAll('#capture-shots img').length);
      return result;
    } finally {
      busy = false;
    }
  }

  async function shootWebcam() {
    const video = el('capture-video');
    if (!video.videoWidth) return { ok: false, error: 'The video input has no frame yet.' };
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.95);
    const label = stream?.getVideoTracks()[0]?.label || 'webcam';
    const result = await bridge.captureWebcamFrame({ dataUrl, label });
    if (!result.ok) {
      setStatus(result.error || 'The video frame could not be saved');
      return result;
    }
    const slot = nextEmptySlot();
    if (slot && result.asset) {
      await assignPhoto(slot.id, result.asset);
      setStatus(`Video frame went into slot ${slot.index + 1}`);
    }
    addThumb(result.asset ?? { name: result.name, dataUrl: null });
    el('capture-shot-count').textContent = String(document.querySelectorAll('#capture-shots img').length);
    return result;
  }

  function addThumb(asset) {
    if (!asset?.dataUrl) return;
    const img = document.createElement('img');
    img.src = asset.dataUrl;
    img.alt = asset.name || 'shot';
    el('capture-shots').prepend(img);
  }

  function open() {
    el('capture-view').hidden = false;
    document.querySelector('.app').classList.add('capture-open');
    refresh();
  }

  async function close() {
    stopPreview();
    stopWebcam();
    el('capture-view').hidden = true;
    document.querySelector('.app').classList.remove('capture-open');
    await bridge.captureStop();
    session = null;
    setConnection('not connected', '');
  }

  el('btn-capture-setup').addEventListener('click', () => start());
  el('btn-shoot').addEventListener('click', () => shoot());
  el('capture-source').addEventListener('change', () => {
    const current = sources.find((s) => s.id === el('capture-source').value);
    el('capture-detail').textContent = current ? current.detail : '';
  });
  el('btn-capture-save').addEventListener('click', async () => {
    await bridge.setSettings({
      folderDir: el('capture-folder').value.trim(),
      countdownSeconds: Number(el('capture-countdown-seconds').value || 0)
    });
    setStatus('Capture settings saved');
    refresh();
  });
  el('capture-countdown-seconds').addEventListener('change', () => {
    bridge.setSettings({ countdownSeconds: Number(el('capture-countdown-seconds').value || 0) });
  });

  return { open, close, refresh, shoot, start, nextEmptySlot };
}
