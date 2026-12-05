(() => {
const $ = s => document.querySelector(s);
const enter = () => { $('#gate').classList.add('hidden'); $('#app').classList.remove('hidden'); $('#logout').classList.remove('hidden'); };
const savedCode = localStorage.getItem('adan_code') || '';
if (localStorage.getItem('adan_ok') && savedCode) enter();
async function checkCode() {
  const c = $('#code').value.trim().toUpperCase();
  const err = $('#gate-err');
  if (!c) { err.textContent = 'اكتب الكود الأول.'; return; }
  $('#enter').disabled = true;
  err.textContent = 'بنتأكد من الكود...';
  try {
    const r = await fetch(CHAT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'check', code: c }) });
    const j = await r.json();
    if (j.ok) { localStorage.setItem('adan_code', c); localStorage.setItem('adan_ok', '1'); err.textContent = ''; enter(); }
    else if (j.error === 'badcode') err.textContent = 'الكود غلط أو مش متفعّل.';
    else err.textContent = 'مش قادر أتأكد من الكود دلوقتي. جرّب تاني.';
  } catch (e) { err.textContent = 'مفيش اتصال بالخدمة. جرّب تاني.'; }
  $('#enter').disabled = false;
}
$('#enter').onclick = checkCode;
$('#code').addEventListener('keydown', e => { if (e.key === 'Enter') $('#enter').click(); });
$('#logout').onclick = () => { localStorage.removeItem('adan_ok'); localStorage.removeItem('adan_code'); sessionStorage.removeItem('adan_ok'); location.reload(); };

document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('hidden', t.id !== 'tab-' + b.dataset.tab));
  $('#video-status').classList.toggle('hidden', b.dataset.tab === 'chat');
});

const CHAT_URL = 'https://script.google.com/macros/s/AKfycbwJL47PynuP63GAlnBoMxd2bMqZD070L074k-ZgXKgaIdVlriKF8OdTbOR0ZbGl9xSK/exec';
const chatHist = [];
const addMsg = (cls, text) => { const d = document.createElement('div'); d.className = 'msg ' + cls; d.textContent = text; $('#chat-log').appendChild(d); $('#chat-log').scrollTop = 1e9; return d; };
async function sendChat() {
  const t = $('#chat-in').value.trim();
  if (!t || $('#chat-send').disabled) return;
  $('#chat-in').value = '';
  addMsg('user', t); chatHist.push({ role: 'user', text: t });
  const wait = addMsg('bot', '...');
  $('#chat-send').disabled = true;
  try {
    const r = await fetch(CHAT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ code: localStorage.getItem('adan_code') || '', messages: chatHist.slice(-12) }) });
    const j = await r.json();
    if (j.text) { wait.textContent = j.text; chatHist.push({ role: 'model', text: j.text }); }
    else {
      chatHist.pop(); wait.className = 'msg bot err';
      if (j.error === 'badcode') wait.textContent = 'الكود مش مقبول. اعمل خروج وادخل بكود صح.';
      else if (j.error === 'limit') wait.textContent = j.scope === 'user' ? ('وصلت لحد الرسايل النهاردة (الحد: ' + (j.max || 30) + '). جرّب تاني بكرة.') : 'الشات وصل لحدّه النهاردة. جرّب تاني بكرة.';
      else if (j.code === 429 || j.code === 503) wait.textContent = 'الشغل زحمة دلوقتي. استنى دقيقة وجرّب تاني.';
      else wait.textContent = 'حصلت مشكلة. جرّب تاني.';
    }
  } catch (e) { chatHist.pop(); wait.className = 'msg bot err'; wait.textContent = 'مفيش اتصال بالخدمة. جرّب تاني.'; }
  $('#chat-send').disabled = false;
}
$('#chat-send').onclick = sendChat;
$('#chat-in').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); } });
$('#merge-files').onchange = e => {
  $('#merge-list').innerHTML = '';
  [...e.target.files].forEach(f => { const li = document.createElement('li'); li.textContent = f.name; $('#merge-list').appendChild(li); });
};

const setStatus = t => $('#status').textContent = t;
const setBar = p => $('#bar-in').style.width = Math.round(Math.max(0, Math.min(1, p)) * 100) + '%';
let ff = null, logBuf = '';
async function engine() {
  if (ff) return ff;
  setStatus('بحمّل المحرك...');
  ff = new FFmpegWASM.FFmpeg();
  ff.on('log', ({ message }) => { logBuf += message + '\n'; });
  ff.on('progress', ({ progress }) => setBar(progress));
  const base = new URL('vendor/', location.href).href;
  await ff.load({ coreURL: base + 'ffmpeg-core.js', wasmURL: base + 'ffmpeg-core.wasm' });
  return ff;
}
async function probe(name) {
  logBuf = '';
  await ff.exec(['-hide_banner', '-i', name]);
  const m = logBuf.match(/Duration: (\d+):(\d+):([\d.]+)/);
  return { audio: /Audio:/.test(logBuf), dur: m ? (+m[1]) * 3600 + (+m[2]) * 60 + parseFloat(m[3]) : 0 };
}
async function put(name, file) { await ff.writeFile(name, new Uint8Array(await file.arrayBuffer())); }
const ENC = ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '24', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart'];

const jobs = {
  async trim() {
    const f = $('#trim-file').files[0]; if (!f) throw 'اختار فيديو الأول.';
    const s = parseFloat($('#trim-start').value) || 0, e = parseFloat($('#trim-end').value);
    if (!(e > s)) throw 'وقت النهاية لازم يكون أكبر من البداية.';
    await put('in.mp4', f);
    await ff.exec(['-ss', String(s), '-i', 'in.mp4', '-t', String(e - s), ...ENC, 'out.mp4']);
    return 'trim';
  },
  async vertical() {
    const f = $('#vert-file').files[0]; if (!f) throw 'اختار فيديو الأول.';
    await put('in.mp4', f);
    const W = 1080, H = 1920;
    let args;
    if ($('#vert-bg').value === 'blur') {
      args = ['-i', 'in.mp4', '-filter_complex',
        `[0:v]split[a][b];[a]scale=270:480:force_original_aspect_ratio=increase,crop=270:480,boxblur=8:2,scale=${W}:${H}[bg];[b]scale=${W}:${H}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[v]`,
        '-map', '[v]', '-map', '0:a?'];
    } else {
      args = ['-i', 'in.mp4', '-vf', `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:black,setsar=1`];
    }
    await ff.exec([...args, ...ENC, 'out.mp4']);
    return 'vertical';
  },
  async merge() {
    const files = [...$('#merge-files').files]; if (files.length < 2) throw 'اختار مقطعين على الأقل.';
    const args = [], parts = []; let k = 0;
    for (let i = 0; i < files.length; i++) {
      const n = `m${i}.mp4`; await put(n, files[i]);
      const p = await probe(n);
      args.push('-i', n);
      const vi = k++;
      let ai = vi;
      if (!p.audio) { args.push('-f', 'lavfi', '-t', String(p.dur || 1), '-i', 'anullsrc=r=44100:cl=stereo'); ai = k++; }
      parts.push(`[${vi}:v]scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30[v${i}];[${ai}:a]aresample=44100,aformat=channel_layouts=stereo[a${i}]`);
    }
    const cat = files.map((_, i) => `[v${i}][a${i}]`).join('') + `concat=n=${files.length}:v=1:a=1[v][a]`;
    await ff.exec([...args, '-filter_complex', parts.join(';') + ';' + cat, '-map', '[v]', '-map', '[a]', ...ENC, 'out.mp4']);
    return 'merge';
  },
  async subs() {
    const f = $('#subs-video').files[0], s = $('#subs-file').files[0];
    if (!f || !s) throw 'اختار الفيديو وملف SRT.';
    await put('in.mp4', f);
    await ff.writeFile('subs.srt', new Uint8Array(await s.arrayBuffer()));
    try { await ff.createDir('/fonts'); } catch (_) {}
    await ff.writeFile('/fonts/naskh.ttf', new Uint8Array(await (await fetch('fonts/naskh-bold.ttf')).arrayBuffer()));
    const size = parseInt($('#subs-size').value) || 22;
    const style = `FontName=Noto Naskh Arabic,FontSize=${size},Bold=1,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=1,Outline=2,Shadow=0,Alignment=2,MarginV=30`;
    await ff.exec(['-i', 'in.mp4', '-vf', `subtitles=subs.srt:fontsdir=/fonts:force_style='${style}'`, ...ENC, 'out.mp4']);
    return 'subs';
  }
};

document.querySelectorAll('.run').forEach(btn => btn.onclick = async () => {
  const all = document.querySelectorAll('.run'); all.forEach(b => b.disabled = true);
  $('#result').classList.add('hidden'); setBar(0);
  try {
    await engine(); setStatus('بشتغل...');
    const kind = await jobs[btn.dataset.run]();
    const data = await ff.readFile('out.mp4');
    const url = URL.createObjectURL(new Blob([data.buffer], { type: 'video/mp4' }));
    const v = $('#out-video'); v.src = url;
    await new Promise(r => { v.onloadedmetadata = r; setTimeout(r, 3000); });
    $('#out-info').textContent = `${v.videoWidth}x${v.videoHeight} | ${v.duration.toFixed(2)}s | ${(data.length / 1048576).toFixed(2)} MB | mp4`;
    $('#out-dl').href = url; $('#out-dl').download = `aden-${kind}.mp4`;
    $('#result').classList.remove('hidden'); setBar(1); setStatus('خلص.');
  } catch (e) {
    setStatus('حصلت مشكلة: ' + (typeof e === 'string' ? e : (e && e.message) || 'غير معروفة'));
    console.error(e);
  } finally { all.forEach(b => b.disabled = false); }
});

// ---- تثبيت التطبيق على الموبايل ----
const installCard = $('#install-card');
const installBtn = $('#install-btn');
const isStandalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
if (installCard) {
  if (isStandalone || localStorage.getItem('adan_install_hide')) installCard.classList.add('hidden');
  const close = $('#install-close');
  if (close) close.onclick = () => { installCard.classList.add('hidden'); localStorage.setItem('adan_install_hide', '1'); };
}
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredInstall = e;
  if (installBtn) installBtn.classList.remove('hidden');
});
if (installBtn) installBtn.onclick = async () => {
  if (!deferredInstall) return;
  installBtn.disabled = true;
  try { deferredInstall.prompt(); await deferredInstall.userChoice; } catch (err) {}
  deferredInstall = null;
  installBtn.classList.add('hidden');
  installBtn.disabled = false;
};
window.addEventListener('appinstalled', () => {
  if (installCard) installCard.classList.add('hidden');
  localStorage.setItem('adan_install_hide', '1');
});

// ---- service worker ----
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
}
})();
