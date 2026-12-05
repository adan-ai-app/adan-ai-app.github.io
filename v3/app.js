(() => {
const $ = s => document.querySelector(s);
const CHAT_URL = 'https://script.google.com/macros/s/AKfycbwJL47PynuP63GAlnBoMxd2bMqZD070L074k-ZgXKgaIdVlriKF8OdTbOR0ZbGl9xSK/exec';

// ---------- معرّف الجهاز ----------
function makeId() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'dev-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}
let DEVICE = localStorage.getItem('aden_dev');
if (!DEVICE) { DEVICE = makeId(); localStorage.setItem('aden_dev', DEVICE); }

// ---------- الشات ----------
const chatHist = [];
const log = $('#chat-log');
function addMsg(cls, text) {
  const d = document.createElement('div');
  d.className = 'msg ' + cls;
  if (text) d.textContent = text;
  log.appendChild(d);
  log.scrollTop = log.scrollHeight;
  return d;
}
function escHtml(s) { return s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])); }
function md(s) {
  return escHtml(s)
    .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
    .replace(/`([^`\n]+)`/g, '<code>$1</code>');
}
function errText(j) {
  if (j.error === 'limit') return j.scope === 'user'
    ? ('وصلت لحد الرسايل النهاردة (الحد: ' + (j.max || 30) + '). جرّب تاني بكرة.')
    : 'الشات وصل لحدّه النهاردة. جرّب تاني بكرة.';
  if (j.code === 429 || j.code === 503) return 'الشغل زحمة دلوقتي. استنى دقيقة وجرّب تاني.';
  if (j.error === 'big') return 'الصورة كبيرة. جرّب صورة أصغر.';
  return 'حصلت مشكلة. جرّب تاني.';
}
// ---------- مزوّد توليد الصور (مكان واحد: بدّل المزوّد من هنا وبس) ----------
const IMAGE_PROVIDER = {
  id: 'pollinations',
  name: 'Pollinations',
  minGapSec: 45,
  buildUrl(prompt, seed) {
    return 'https://image.pollinations.ai/prompt/' + encodeURIComponent(prompt) +
      '?width=768&height=768&seed=' + seed + '&nologo=true';
  },
  async generate(prompt) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 60000);
    try {
      let lastErr = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        const seed = Math.floor(Math.random() * 1000000);
        try {
          const r = await fetch(this.buildUrl(prompt, seed), { signal: ctrl.signal, cache: 'no-store' });
          if (r.ok) return await r.blob();
          const err = new Error('imgfail');
          err.status = r.status;
          err.retry = parseInt(r.headers.get('Retry-After') || '0', 10);
          lastErr = err;
          if (r.status === 402) throw err;
        } catch (e) {
          if (e.name === 'AbortError' || e.status === 402) throw e;
          lastErr = e;
        }
        if (attempt === 0) await new Promise(res => setTimeout(res, 2500));
      }
      throw lastErr || new Error('imgfail');
    } finally { clearTimeout(timer); }
  }
};

function isImageRequest(t) {
  const s = String(t).toLowerCase();
  const verb = /(ارسم|ارسمل[يى]|اعمل|اعمل[يى]|صمم|صممل[يى]|ولّد|ولّدل[يى]|عايز|عاوز|محتاج|ممكن|generate|draw|create|make)/.test(s);
  const noun = /(صور|صوره|صورة|لوجو|شعار|بوستر|بانر|ايقون|أيقون|غلاف|image|picture|logo|poster|icon|banner)/.test(s);
  const aboutUploaded = /(الصورة دي|الصورة دى|في الصورة|ف الصورة|اللي في الصورة|المرفقة)/.test(s);
  return verb && noun && !aboutUploaded;
}

function imgErrText(e) {
  if (e && e.status === 402) {
    const s = (e.retry && e.retry > 0) ? e.retry : IMAGE_PROVIDER.minGapSec;
    return 'الخدمة المجانية بتسمح بصورة واحدة كل 45 ثانية. استنى ' + s + ' ثانية وجرّب تاني.';
  }
  if (e && e.name === 'AbortError') return 'توليد الصورة خد وقت أطول من المتوقع. جرّب تاني.';
  return 'مش قادر أولّد الصورة دلوقتي. جرّب تاني بعد شوية.';
}

async function toEnglishPrompt(t) {
  try {
    const r = await fetch(CHAT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ device: DEVICE, messages: [{ role: 'user', text: 'اكتب وصف إنجليزي قصير في سطر واحد لتوليد صورة عن الطلب ده، الوصف بس من غير أي مقدمات أو شرح: ' + t }] })
    });
    const j = await r.json();
    let p = String(j.text || '').trim();
    p = p.split('\n')[0].replace(/^[\s"']+|[\s"]+$/g, '').slice(0, 300);
    return p || t;
  } catch (e) { return t; }
}

async function sendImagePrompt(t) {
  const ta = $('#chat-in');
  addMsg('user', t);
  chatHist.push({ role: 'user', text: t });
  ta.value = ''; grow();
  const box = addMsg('bot');
  box.innerHTML = '<div class="genload"><span class="spin"></span> بجهّز الصورة…</div>';
  $('#chat-send').disabled = true;
  try {
    const prompt = await toEnglishPrompt(t);
    const blob = await IMAGE_PROVIDER.generate(prompt);
    const url = URL.createObjectURL(blob);
    box.innerHTML = '';
    const im = document.createElement('img');
    im.className = 'genimg'; im.src = url; im.alt = t;
    const a = document.createElement('a');
    a.className = 'dlbtn'; a.href = url; a.download = 'aden-ai-' + Date.now() + '.jpg';
    a.textContent = 'تحميل الصورة';
    box.appendChild(im);
    box.appendChild(a);
    chatHist.push({ role: 'model', text: 'الصورة جاهزة.' });
  } catch (e) {
    chatHist.pop();
    box.className = 'msg bot bad';
    box.textContent = imgErrText(e);
  }
  $('#chat-send').disabled = false;
  log.scrollTop = log.scrollHeight;
}

async function sendChat(text, image) {
  if ($('#chat-send').disabled) return;
  const t = (text || '').trim();
  if (!t && !image) return;
  if (!image && isImageRequest(t)) return sendImagePrompt(t);
  const bubble = addMsg('user', t);
  const entry = { role: 'user', text: t };
  if (image) {
    const im = document.createElement('img');
    im.src = image.preview;
    im.className = 'shot';
    bubble.appendChild(im);
    entry.image = { mime: image.mime, data: image.data };
  }
  chatHist.push(entry);
  const ta = $('#chat-in');
  ta.value = ''; grow();
  const wait = addMsg('bot', '...');
  $('#chat-send').disabled = true;
  try {
    const payload = { device: DEVICE, messages: chatHist.slice(-8) };
    const r = await fetch(CHAT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) });
    const j = await r.json();
    if (j.text) {
      wait.innerHTML = md(j.text);
      if (j.sources && j.sources.length) {
        const src = document.createElement('div');
        src.className = 'srcs';
        j.sources.slice(0, 4).forEach(s0 => {
          const a = document.createElement('a');
          a.href = s0.url; a.target = '_blank'; a.rel = 'noopener';
          a.textContent = s0.title || 'مصدر';
          src.appendChild(a);
        });
        wait.appendChild(src);
      }
      chatHist.push({ role: 'model', text: j.text });
    }
    else { chatHist.pop(); wait.className = 'msg bot bad'; wait.textContent = errText(j); }
  } catch (e) {
    chatHist.pop(); wait.className = 'msg bot bad'; wait.textContent = 'مفيش اتصال بالخدمة. جرّب تاني.';
  }
  $('#chat-send').disabled = false;
  log.scrollTop = log.scrollHeight;
}
const ta = $('#chat-in');
function grow() { ta.style.height = 'auto'; ta.style.height = Math.min(120, ta.scrollHeight) + 'px'; }
ta.addEventListener('input', grow);
ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(ta.value); } });
$('#composer').addEventListener('submit', e => { e.preventDefault(); sendChat(ta.value); });

// ---------- الشيت ----------
const sheet = $('#sheet');
function openSheet() { sheet.classList.remove('hidden'); }
function closeSheet() { sheet.classList.add('hidden'); }
$('#attach-btn').onclick = openSheet;
$('#sheet-close').onclick = closeSheet;
sheet.addEventListener('click', e => { if (e.target === sheet) closeSheet(); });

// ---------- الصور ----------
function shrink(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const max = 1024;
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const w = Math.round(img.width * k), h = Math.round(img.height * k);
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      const dataUrl = c.toDataURL('image/jpeg', 0.8);
      URL.revokeObjectURL(url);
      resolve({ mime: 'image/jpeg', data: dataUrl.split(',')[1], preview: dataUrl });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
    img.src = url;
  });
}
$('#img-input').onchange = async e => {
  const f = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!f) return;
  closeSheet();
  try {
    const img = await shrink(f);
    if (img.data.length > 4 * 1024 * 1024) { addMsg('bot bad', 'الصورة كبيرة. جرّب صورة أصغر.'); return; }
    sendChat(ta.value, img);
  } catch (err) { addMsg('bot bad', 'مش قادر أقرا الصورة دي. جرّب صورة تانية.'); }
};

// ---------- الفيديو ----------
let lastVideo = null;
$('#vid-input').onchange = e => {
  const f = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!f) return;
  closeSheet();
  lastVideo = f;
  const url = URL.createObjectURL(f);
  const b = addMsg('user');
  const v = document.createElement('video');
  v.src = url; v.controls = true; v.playsInline = true; v.className = 'preview';
  b.appendChild(v);
  const row = document.createElement('div');
  row.className = 'chips';
  const t1 = document.createElement('button');
  t1.className = 'chip'; t1.textContent = 'أدوات الفيديو';
  t1.onclick = () => { loadVideo(f); openTools(); };
  const t2 = document.createElement('button');
  t2.className = 'chip'; t2.textContent = 'شات عن الفيديو';
  t2.onclick = () => { ta.value = 'عندي فيديو عايز أعمل عليه شغل. إيه أحسن حاجة أعملها؟'; ta.focus(); grow(); };
  row.appendChild(t1); row.appendChild(t2);
  b.appendChild(row);
  log.scrollTop = log.scrollHeight;
};

// ---------- أدوات الفيديو ----------
const tools = $('#tools');
function openTools() { tools.classList.remove('hidden'); }
function closeTools() { tools.classList.add('hidden'); }
$('#tools-close').onclick = closeTools;
$('#tools-btn').onclick = openTools;
const ib = $('#install-btn');
if (ib) ib.onclick = () => { if (deferredInstall) { deferredInstall.prompt(); deferredInstall = null; ib.hidden = true; } else { addMsg('bot', 'أندرويد (كروم): افتح القائمة (الثلاث نقط فوق) واختار «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».\nآيفون (سفاري): زرار المشاركة، وبعدين «إضافة إلى الشاشة الرئيسية».'); } };
[['trim-file','name-trim-file'],['vert-file','name-vert-file'],['merge-files','name-merge-files'],['subs-video','name-subs-video'],['subs-file','name-subs-file']].forEach(pair => {
  const inp = $('#' + pair[0]), out = $('#' + pair[1]);
  if (!inp || !out) return;
  inp.addEventListener('change', () => {
    const fs = [...(inp.files || [])];
    out.textContent = fs.length ? (fs.length > 1 ? (fs.length + ' ملفات') : fs[0].name) : 'مافيش ملف';
  });
});
tools.addEventListener('click', e => { if (e.target === tools) closeTools(); });
function loadVideo(file) {
  ['#trim-file', '#vert-file', '#subs-video', '#merge-files'].forEach(sel => {
    const inp = $(sel);
    if (!inp) return;
    try {
      const dt = new DataTransfer();
      dt.items.add(file);
      inp.files = dt.files;
      inp.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (err) {}
  });
}
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('hidden', t.id !== 'tab-' + b.dataset.tab));
});

// ---------- التثبيت ----------
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault(); deferredInstall = e;
  const b = document.getElementById('install-btn'); if (b) b.hidden = false;
});
const isStandalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;

// ---------- أفعال الشيت ----------
document.querySelectorAll('#sheet [data-act]').forEach(b => b.onclick = async () => {
  const a = b.dataset.act;
  if (a === 'image') { $('#img-input').click(); }
  else if (a === 'video') { $('#vid-input').click(); }
  else if (a === 'tools') { closeSheet(); openTools(); }
  else if (a === 'install') {
    if (isStandalone) { closeSheet(); addMsg('bot', 'التطبيق متثبت على جهازك خلاص.'); return; }
    if (deferredInstall) { closeSheet(); deferredInstall.prompt(); deferredInstall = null; return; }
    closeSheet();
    addMsg('bot', 'أندرويد (كروم): افتح القائمة (الثلاث نقط فوق) واختار «إضافة إلى الشاشة الرئيسية».\nآيفون (سفاري): زرار المشاركة، وبعدين «إضافة إلى الشاشة الرئيسية».');
  }
});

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
  const base = location.origin + '/vendor/';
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


// ---- service worker ----
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').then(r => r.update().catch(() => {})).catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (sessionStorage.getItem('aden_reloaded')) return;
      sessionStorage.setItem('aden_reloaded', '1');
      location.reload();
    });
  });
}
})();
