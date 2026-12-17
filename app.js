/* Gambut Kita – semua perhitungan berjalan di peramban (tanpa backend). */
const D = window.SABANGAU; // [day,temp,wt,sm,rf] dari data/sabangau_sample.csv
const days = D.map(r => r[0]);
const RAW = { temp: D.map(r => r[1]), wt: D.map(r => r[2]), sm: D.map(r => r[3]), rf: D.map(r => r[4]) };
const LABEL = { wt: 'Muka air tanah (m)', sm: 'Kelembapan tanah (%)', rf: 'Curah hujan (satuan dataset)', temp: 'Suhu (°C)' };
const VARS = ['wt', 'sm', 'rf', 'temp'], THRESH = -0.4;
const $ = s => document.querySelector(s);
const fmt = (v, d = 2) => v == null || isNaN(v) ? '—' : v.toFixed(d).replace('.', ',');
const missIdx = a => a.map((v, i) => v == null ? i : -1).filter(i => i >= 0);

/* ---------- Imputasi ---------- */
function linear(a) {
  const k = a.map((v, i) => v == null ? -1 : i).filter(i => i >= 0), o = a.slice();
  a.forEach((v, i) => {
    if (v != null) return;
    const l = k.filter(j => j < i).pop(), r = k.find(j => j > i);
    o[i] = l == null ? a[r] : r == null ? a[l] : a[l] + (a[r] - a[l]) * (i - l) / (r - l);
  });
  return o;
}
function movavg(a, w = 3) {
  return a.map((v, i) => {
    if (v != null) return v;
    for (let x = w; x < a.length; x++) {
      const vs = a.slice(Math.max(0, i - x), i + x + 1).filter(u => u != null);
      if (vs.length) return vs.reduce((s, u) => s + u, 0) / vs.length;
    }
  });
}
const METHODS = { linear: { name: 'Interpolasi linier', fn: linear }, ma: { name: 'Rata-rata bergerak (±3)', fn: a => movavg(a) } };
const IMP = {}; for (const m in METHODS) { IMP[m] = {}; VARS.forEach(v => IMP[m][v] = METHODS[m].fn(RAW[v])); }
const FIN = IMP.linear; // dataset akhir yang dipakai untuk proyeksi & risiko

function rng(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function evaluate(a, seed) {
  const r = rng(seed), known = a.map((v, i) => v == null ? -1 : i).filter(i => i >= 0);
  for (let i = known.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [known[i], known[j]] = [known[j], known[i]]; }
  const hid = known.slice(0, Math.round(known.length * 0.1)), b = a.slice(); hid.forEach(i => b[i] = null);
  const out = {};
  for (const m in METHODS) {
    const est = METHODS[m].fn(b), e = hid.map(i => est[i] - a[i]);
    const nz = hid.filter(i => a[i] !== 0);
    out[m] = { rmse: Math.sqrt(e.reduce((s, x) => s + x * x, 0) / e.length),
      mape: nz.length ? nz.reduce((s, i) => s + Math.abs((est[i] - a[i]) / a[i]), 0) / nz.length * 100 : null };
  }
  return { n: hid.length, out };
}
const meanEval = v => { const acc = { linear: 0, ma: 0 }; for (let s = 1; s <= 200; s++) { const e = evaluate(RAW[v], s).out; for (const m in acc) acc[m] += e[m].rmse / 200; } return acc; };

/* ---------- Proyeksi & risiko ---------- */
function projLinear(a, N, h = 4) {
  const y = a.slice(-N), x = y.map((_, i) => i), mx = (N - 1) / 2, my = y.reduce((s, v) => s + v, 0) / N;
  const b = x.reduce((s, xi, i) => s + (xi - mx) * (y[i] - my), 0) / x.reduce((s, xi) => s + (xi - mx) ** 2, 0), a0 = my - b * mx;
  return { slope: b, pred: Array.from({ length: h }, (_, k) => a0 + b * (N + k)) };
}
const LEVELS = [
  { n: 'Rendah', act: 'Pantau rutin dan jaga sekat kanal agar muka air tetap tinggi.' },
  { n: 'Sedang', act: 'Tambah frekuensi pemantauan, periksa sekat kanal, siapkan peralatan pemadam.' },
  { n: 'Tinggi', act: 'Lakukan pembasahan lahan, patroli setiap hari, tegaskan larangan membakar.' },
  { n: 'Ekstrem', act: 'Siaga penuh: patroli intensif, siagakan regu pemadam, pembasahan prioritas, koordinasi dengan BPBD.' }];
function classify(wt, sm, rf7) {
  let l = wt >= THRESH ? 0 : wt >= -0.6 ? 1 : wt >= -0.8 ? 2 : 3; const notes = [];
  if (wt < THRESH && sm < 45) { l = Math.min(3, l + 1); notes.push('tanah sangat kering (+1 kelas)'); }
  if (rf7 > 0.05) { l = Math.max(0, l - 1); notes.push('hujan 7 hari cukup besar (−1 kelas)'); }
  return { l, notes };
}
const rf7At = i => FIN.rf.slice(Math.max(0, i - 6), i + 1).reduce((s, v) => s + v, 0);
const CLS = days.map((_, i) => classify(FIN.wt[i], FIN.sm[i], rf7At(i)).l);
const LAST = days.length - 1;

/* ---------- Grafik SVG ---------- */
function chart(el, o) {
  const W = 720, H = 280, L = 48, R = 10, T = 22, B = 28, xs = o.xs, x0 = xs[0] - .5, x1 = xs[xs.length - 1] + .5;
  const vals = o.series.flatMap(s => s.y).filter(v => v != null).concat(o.hline ? [o.hline.v] : []);
  let lo = Math.min(...vals), hi = Math.max(...vals); const pad = (hi - lo) * .08 || 1; lo -= pad; hi += pad;
  const sx = x => L + (x - x0) / (x1 - x0) * (W - L - R), sy = v => T + (hi - v) / (hi - lo) * (H - T - B);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${o.title || 'grafik'}">`;
  (o.miss || []).forEach(i => s += `<rect x="${sx(xs[i] - .5)}" y="${T}" width="${(W - L - R) / (x1 - x0)}" height="${H - T - B}" fill="#c0392b" opacity=".18"/>`);
  for (let k = 0; k <= 4; k++) { const v = lo + (hi - lo) * k / 4; s += `<line x1="${L}" x2="${W - R}" y1="${sy(v)}" y2="${sy(v)}" stroke="#e3d9c6"/><text x="${L - 5}" y="${sy(v) + 4}" text-anchor="end">${fmt(v, hi - lo < 1 ? 2 : 1)}</text>`; }
  const step = xs.length > 100 ? 24 : 5; xs.forEach((x, i) => { if (i % step === 0) s += `<text x="${sx(x)}" y="${H - 8}" text-anchor="middle">${x}</text>`; });
  if (o.hline) s += `<line x1="${L}" x2="${W - R}" y1="${sy(o.hline.v)}" y2="${sy(o.hline.v)}" stroke="#c0392b" stroke-dasharray="6 4"/><text x="${W - R}" y="${sy(o.hline.v) - 4}" text-anchor="end" style="fill:#c0392b">${o.hline.label}</text>`;
  o.series.forEach(se => {
    let d = '', pen = false; se.y.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${sx(xs[i]).toFixed(1)},${sy(v).toFixed(1)}`; pen = true; });
    if (!se.dotsOnly) s += `<path d="${d}" fill="none" stroke="${se.color}" stroke-width="2" ${se.dash ? 'stroke-dasharray="5 4"' : ''}/>`;
    (se.dots || []).forEach(i => se.y[i] != null && (s += `<circle cx="${sx(xs[i])}" cy="${sy(se.y[i])}" r="3.5" fill="${se.color}" stroke="#fff"/>`));
  });
  let lx = L; o.series.forEach(se => { s += `<rect x="${lx}" y="4" width="10" height="10" fill="${se.color}" rx="2"/><text x="${lx + 14}" y="13">${se.name}</text>`; lx += 24 + se.name.length * 6; });
  $(el).innerHTML = s + '</svg>';
}
function segment(el, onPick, def) {
  $(el).innerHTML = VARS.map(v => `<button data-v="${v}">${LABEL[v].split(' (')[0]}</button>`).join('');
  const set = v => { $(el).querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); onPick(v); };
  $(el).onclick = e => e.target.dataset.v && set(e.target.dataset.v); set(def);
}

/* ---------- Halaman Mulai ---------- */
function renderStart() {
  const c = classify(FIN.wt[LAST], FIN.sm[LAST], rf7At(LAST)), L = LEVELS[c.l];
  $('#status').innerHTML = `<small class="note">Pengamatan terakhir (hari ke-${days[LAST]})</small>
    <p><span class="badge c${c.l}">Risiko ${L.n}</span></p>
    <p>Muka air tanah <b>${fmt(FIN.wt[LAST])} m</b> (ambang kritis ${fmt(THRESH, 1)} m) · kelembapan tanah <b>${fmt(FIN.sm[LAST], 1)}%</b> · hujan 7 hari <b>${fmt(rf7At(LAST), 3)}</b></p>
    <p><b>Yang sebaiknya dilakukan:</b> ${L.act}</p>${c.notes.length ? `<p class="note">Penyesuaian: ${c.notes.join('; ')}.</p>` : ''}`;
  const S = [['data', '1. Kenali datanya', 'Grafik dan titik data yang hilang'], ['imputasi', '2. Tambal data', 'Dua metode imputasi dan uji akurasinya'], ['risiko', '3. Proyeksi & risiko', '4 hari ke depan dan 4 kelas risiko'], ['kuis', '4. Kuis', 'Soal dihitung dari data nyata'], ['metodologi', '5. Metodologi', 'Sumber, asumsi, keterbatasan']];
  $('#steps').innerHTML = S.map(s => `<a class="step" href="#${s[0]}"><b>${s[1]}</b><span>${s[2]}</span></a>`).join('');
}

/* ---------- Data ---------- */
function renderData() {
  $('#n-obs').textContent = days.length;
  const row = days.map((d, i) => `<tr><td>${d}</td>${['temp', 'wt', 'sm', 'rf'].map(v => RAW[v][i] == null ? '<td class="miss">hilang</td>' : `<td>${fmt(RAW[v][i], v === 'wt' || v === 'rf' ? 3 : 1)}</td>`).join('')}</tr>`).join('');
  $('#table').innerHTML = `<table><tr><th>Hari</th><th>Suhu</th><th>WT (m)</th><th>SM (%)</th><th>Hujan</th></tr>${row}</table>`;
  segment('#var-data', v => {
    const m = missIdx(RAW[v]);
    chart('#chart-data', { xs: days, title: LABEL[v], miss: m, series: [{ y: RAW[v], color: '#5a7d3a', name: LABEL[v] }], hline: v === 'wt' ? { v: THRESH, label: 'ambang −0,4 m' } : null });
    $('#missing-note').textContent = m.length ? `Data hilang pada variabel ini: ${m.length} hari (hari ke-${m.map(i => days[i]).join(', ')}).` : 'Tidak ada data hilang.';
  }, 'wt');
}

/* ---------- Imputasi ---------- */
let seed = 7, impVar = 'wt';
function renderImp() {
  const v = impVar, m = missIdx(RAW[v]);
  chart('#chart-imp', { xs: days, title: 'Imputasi ' + LABEL[v], miss: m, series: [
    { y: IMP.ma[v], color: '#e07a2f', dash: true, name: 'Rata-rata bergerak', dots: m },
    { y: IMP.linear[v], color: '#3a6fb0', name: 'Linier (hasil imputasi)', dots: m },
    { y: RAW[v], color: '#4a3426', name: 'Data asli' }] });
  const e = evaluate(RAW[v], seed), avg = meanEval(v), best = avg.linear <= avg.ma ? 'linear' : 'ma';
  $('#eval').innerHTML = `<tr><th>Metode</th><th>RMSE (1 percobaan)</th><th>MAPE (%)</th><th>RMSE rata-rata 200 percobaan</th></tr>` +
    Object.keys(METHODS).map(k => `<tr class="${k === best ? 'best' : ''}"><td>${METHODS[k].name}${k === best ? ' ★' : ''}</td><td>${fmt(e.out[k].rmse, 4)}</td><td>${e.out[k].mape == null ? 'n/a' : fmt(e.out[k].mape, 2)}</td><td>${fmt(avg[k], 4)}</td></tr>`).join('');
  $('#eval-text').textContent = `Percobaan #${seed}: ${e.n} nilai diketahui disembunyikan. Metode terbaik untuk ${LABEL[v].split(' (')[0].toLowerCase()} berdasarkan RMSE rata-rata: ${METHODS[best].name}. MAPE tidak dihitung pada nilai asli nol (mis. hari tanpa hujan).`;
}
function setupImp() {
  segment('#var-imp', v => { impVar = v; renderImp(); }, 'wt');
  $('#reseed').onclick = () => { seed = Math.floor(Math.random() * 9999) + 1; renderImp(); };
  $('#export').onclick = () => {
    const rows = ['day,temperature,water_table_m,soil_moisture_pct,rainfall,imputed_vars'];
    days.forEach((d, i) => rows.push([d, ...['temp', 'wt', 'sm', 'rf'].map(v => FIN[v][i].toFixed(5)), VARS.filter(v => RAW[v][i] == null).join('|')].join(',')));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([rows.join('\n')], { type: 'text/csv' })); a.download = 'sabangau_imputasi_linier.csv'; a.click();
  };
}

/* ---------- Proyeksi & risiko ---------- */
const PROJ = N => { const p = projLinear(FIN.wt, N), s = projLinear(FIN.sm, N), r7 = FIN.rf.slice(-7).reduce((a, b) => a + b, 0);
  return { p, cls: p.pred.map((w, k) => classify(Math.min(0, w), s.pred[k], r7)), sm: s.pred, r7 }; };
function renderProj() {
  const N = +$('#n-days').value; $('#n-val').textContent = N;
  const P = PROJ(N), tail = 40, xs = [...days.slice(-tail), ...P.p.pred.map((_, k) => days[LAST] + k + 1)];
  const hist = [...FIN.wt.slice(-tail), ...P.p.pred.map(() => null)], fut = xs.map((_, i) => i < tail - 1 ? null : i === tail - 1 ? FIN.wt[LAST] : P.p.pred[i - tail]);
  chart('#chart-proj', { xs, title: 'Proyeksi muka air tanah', hline: { v: THRESH, label: 'ambang −0,4 m' }, series: [{ y: hist, color: '#4a3426', name: 'Muka air (imputasi linier)' }, { y: fut, color: '#c0392b', dash: true, name: 'Proyeksi', dots: [tail, tail + 1, tail + 2, tail + 3] }] });
  $('#proj-cards').innerHTML = P.p.pred.map((w, k) => { const c = P.cls[k], L = LEVELS[c.l]; return `<div class="card"><small class="note">Hari ke-${days[LAST] + k + 1} (+${k + 1})</small><p><b>${fmt(Math.min(0, w))} m</b></p><span class="badge c${c.l}">${L.n}</span><p class="note">${L.act}</p></div>`; }).join('');
}
function renderRules() {
  $('#rules').innerHTML = `<div class="card"><p><b>Langkah 1 – kelas dasar dari muka air tanah (WT):</b></p>
    <div class="rule"><span class="badge c0">Rendah</span><span>WT ≥ −0,4 m (di atas ambang PP No. 57/2016)</span></div>
    <div class="rule"><span class="badge c1">Sedang</span><span>−0,6 m ≤ WT &lt; −0,4 m</span></div>
    <div class="rule"><span class="badge c2">Tinggi</span><span>−0,8 m ≤ WT &lt; −0,6 m</span></div>
    <div class="rule"><span class="badge c3">Ekstrem</span><span>WT &lt; −0,8 m</span></div>
    <p><b>Langkah 2 – penyesuaian:</b> naik 1 kelas bila WT di bawah ambang <i>dan</i> kelembapan tanah &lt; 45%; turun 1 kelas bila total hujan 7 hari terakhir &gt; 0,05.</p>
    <p class="note">Batas 0,2 m per kelas dan angka 45% serta 0,05 adalah pilihan penulis, disesuaikan dengan sebaran data Sabangau (WT −1,04 sampai −0,43 m), dan belum divalidasi lapangan.</p></div>
    <h3>Tindakan per kelas</h3>${LEVELS.map((L, i) => `<div class="rule"><span class="badge c${i}">${L.n}</span><span>${L.act}</span></div>`).join('')}`;
  const cnt = [0, 0, 0, 0]; CLS.forEach(c => cnt[c]++);
  $('#dist').innerHTML = `<div class="bar">${cnt.map((n, i) => n ? `<div class="c${i}" style="width:${n / CLS.length * 100}%">${n}</div>` : '').join('')}</div><p class="note">Jumlah hari per kelas dari ${CLS.length} hari: ${cnt.map((n, i) => `${LEVELS[i].n} ${n}`).join(' · ')}.</p>`;
}

/* ---------- Kuis (soal dihitung dari data) ---------- */
function buildQuiz() {
  const r = rng(42), shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const Q = (q, ok, bad, why) => ({ q, ok, opts: shuffle([ok, ...bad]), why });
  const known = a => a.filter(v => v != null), kw = known(RAW.wt), kr = known(RAW.rf);
  const below = Math.round(kw.filter(v => v < THRESH).length / kw.length * 100), dry = Math.round(kr.filter(v => v === 0).length / kr.length * 100);
  const pcts = p => shuffle([10, 25, 50, 75, 90, 100].filter(x => x !== p)).slice(0, 3).map(x => x + '%');
  const avg = meanEval('wt'), bestLin = avg.linear <= avg.ma, P = PROJ(14), cls = LEVELS[CLS[LAST]].n;
  const minI = RAW.wt.indexOf(Math.min(...kw));
  return [
    Q('Berapa muka air tanah kritis menurut PP No. 57 Tahun 2016 yang dipakai di sini?', '−0,4 m', ['−0,1 m', '−1,0 m', '0 m (di permukaan)'], 'Bila muka air turun di bawah −0,4 m, gambut mengering dan mudah terbakar.'),
    Q('Dari hari yang muka airnya terukur, berapa persen yang berada di bawah ambang −0,4 m?', below + '%', pcts(below), `Dari ${kw.length} hari terukur, ${kw.filter(v => v < THRESH).length} hari berada di bawah ambang.`),
    Q('Pada uji sembunyikan-10%, metode mana yang galat RMSE-nya lebih kecil untuk muka air tanah?', bestLin ? 'Interpolasi linier' : 'Rata-rata bergerak', [bestLin ? 'Rata-rata bergerak' : 'Interpolasi linier', 'Keduanya persis sama', 'Tidak bisa dibandingkan'], `RMSE rata-rata 200 percobaan: linier ${fmt(avg.linear, 4)} m, rata-rata bergerak ${fmt(avg.ma, 4)} m.`),
    Q(`Berapa kelas risiko pada hari terakhir data (hari ke-${days[LAST]}) menurut aturan aplikasi ini?`, cls, LEVELS.map(l => l.n).filter(n => n !== cls), `WT ${fmt(FIN.wt[LAST])} m, kelembapan ${fmt(FIN.sm[LAST], 1)}%, hujan 7 hari ${fmt(rf7At(LAST), 3)}.`),
    Q('Dengan regresi linier 14 hari terakhir, ke mana arah muka air tanah 4 hari ke depan?', P.p.slope < 0 ? 'Turun (makin dalam)' : 'Naik (mendekati permukaan)', [P.p.slope < 0 ? 'Naik (mendekati permukaan)' : 'Turun (makin dalam)', 'Persis tetap'], `Kemiringan tren ${fmt(P.p.slope, 4)} m per hari. Ingat: proyeksi sederhana tidak melihat hujan yang akan datang.`),
    Q('Mengapa muka air tanah yang dalam berbahaya?', 'Gambut mengering sehingga mudah menyala dan apinya dapat menjalar di bawah permukaan', ['Karena tanaman tumbuh terlalu cepat', 'Karena gambut jadi lebih dingin', 'Karena hujan otomatis berhenti'], 'Gambut basah sulit terbakar; gambut kering adalah bahan bakar yang sangat baik.'),
    Q('Berapa persen hari (dengan data hujan terukur) yang tanpa hujan sama sekali?', dry + '%', pcts(dry), 'Periode kering panjang menurunkan muka air dan menaikkan risiko.'),
    Q('Pada hari ke berapa muka air tanah terukur paling dalam?', 'Hari ke-' + days[minI], [...new Set([-40, -17, 23, -60, -9, 12, 31].map(o => days[minI] + o).filter(d => d >= 1 && d <= 192 && d !== days[minI]))].slice(0, 3).map(d => 'Hari ke-' + d), `Nilainya ${fmt(kw.reduce((a, b) => Math.min(a, b)), 3)} m.`)];
}
function setupQuiz() {
  const Qs = buildQuiz(); let i = 0, score = 0, log = [];
  const box = $('#quiz');
  const show = () => {
    if (i >= Qs.length) { box.innerHTML = `<h3>Skor kamu: ${score} / ${Qs.length}</h3><p>${score >= 7 ? 'Hebat! Kamu sudah paham dasar membaca risiko gambut.' : score >= 4 ? 'Lumayan. Baca lagi bagian Imputasi dan Risiko, lalu coba lagi.' : 'Jangan menyerah: pelajari lagi dari menu Data, lalu ulangi kuis.'}</p>${log.map(l => `<p>${l.ok ? '✅' : '❌'} ${l.q}</p>`).join('')}<button class="btn" id="again">Ulangi</button>`; $('#again').onclick = () => { i = 0; score = 0; log = []; show(); }; return; }
    const q = Qs[i];
    box.innerHTML = `<div class="prog"><i style="width:${i / Qs.length * 100}%"></i></div><p class="note">Soal ${i + 1} dari ${Qs.length}</p><b>${q.q}</b>${q.opts.map((o, k) => `<button class="opt" data-k="${k}">${o}</button>`).join('')}<div id="fb"></div>`;
    box.querySelectorAll('.opt').forEach(b => b.onclick = () => {
      const ok = q.opts[b.dataset.k] === q.ok; if (ok) score++; log.push({ q: q.q, ok });
      box.querySelectorAll('.opt').forEach(x => { x.disabled = true; if (q.opts[x.dataset.k] === q.ok) x.classList.add('ok'); });
      if (!ok) b.classList.add('no');
      $('#fb').innerHTML = `<div class="fb">${ok ? '✅ Benar. ' : '❌ Belum tepat. '}${q.why}</div><button class="btn" id="next">${i + 1 < Qs.length ? 'Lanjut' : 'Lihat skor'}</button>`;
      $('#next').onclick = () => { i++; show(); };
    });
  };
  show();
}

/* ---------- Metodologi ---------- */
function renderMethod() {
  $('#metode').innerHTML = `<p><b>Sumber data.</b> ${days.length} pengamatan harian lahan gambut Sabangau, Kalimantan Tengah (suhu, muka air tanah, kelembapan tanah, curah hujan), dibagikan dosen dalam format CSV. Data tidak diubah; angka berformat koma desimal dibaca apa adanya. Satuan curah hujan tidak dinyatakan dalam berkas.</p>
  <p><b>Metode.</b> Alur mengikuti baseline paket R <i>peatfr</i> (imputasi, peramalan, indeks kerentanan) dalam versi sederhana. Imputasi memakai interpolasi linier dan rata-rata bergerak ±3 hari; akurasinya diuji dengan menyembunyikan ±10% nilai yang diketahui lalu menghitung RMSE dan MAPE (bab pengolahan deret waktu pada modul Syam'ani, 2025). Proyeksi 4 hari memakai regresi linier N hari terakhir. Kelas risiko memakai aturan buatan sendiri berbasis ambang −0,4 m (PP No. 57 Tahun 2016), kelembapan tanah, dan hujan 7 hari.</p>
  <p><b>Asumsi.</b> Satu titik pengamatan mewakili lahan; interpolasi linier cocok untuk celah pendek; tren beberapa hari terakhir berlanjut 4 hari ke depan; hujan di masa depan diabaikan pada proyeksi risiko (memakai rata-rata 7 hari terakhir).</p>
  <p><b>Keterbatasan.</b> Seluruh muka air tanah dalam data berada di bawah −0,4 m sehingga ambang tunggal tidak membedakan hari; batas kelas tambahan (−0,6/−0,8 m, 45%, 0,05) dipilih penulis dan belum divalidasi lapangan. Pada celah panjang, imputasi hanya tebakan. Proyeksi tidak melihat prakiraan cuaca. Ini bukan PFVI penuh dan <b>bukan alat peringatan dini resmi</b>; jangan dipakai untuk keputusan operasional.</p>
  <p><b>Sumber &amp; pustaka.</b> Mahdiyasa et al. (2025), Ecological Informatics, doi:10.1016/j.ecoinf.2025.103532; Taufik et al. (2022), Agricultural and Forest Meteorology; paket peatfr (github.com/mellygsln/peatfr) sebagai rujukan konsep saja, tanpa menyalin kode; Syam'ani (2025), Pemrosesan Citra Penginderaan Jauh Berbasis Python dan Google Earth Engine Vol. 1, ULM Press. Grafik digambar dengan SVG buatan sendiri; tanpa pustaka eksternal. Kode dibantu alat AI dan dipahami penulis.</p>`;
}

/* ---------- Navigasi ---------- */
function route() {
  const h = (location.hash || '#mulai').slice(1), id = document.getElementById(h) ? h : 'mulai';
  document.querySelectorAll('.page').forEach(p => p.classList.toggle('on', p.id === id));
  document.querySelectorAll('#tabs a').forEach(a => { const on = a.getAttribute('href') === '#' + id; a.classList.toggle('on', on); on && a.scrollIntoView({ inline: 'center', block: 'nearest' }); });
  window.scrollTo(0, 0);
}
renderStart(); renderData(); setupImp(); renderRules(); renderMethod(); setupQuiz();
$('#n-days').oninput = renderProj; renderProj();
window.addEventListener('hashchange', route); route();
