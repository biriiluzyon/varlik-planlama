'use strict';

/* =====================================================================
   VARLIK VE HARCAMA TAKİP — app.js
   Bağımlılık yok. Veriler localStorage'da kalır. Kur servisleri
   çevrimdışıyken sessizce başarısız olur; uygulama elle girilen
   kurlarla tam çalışır.
   ===================================================================== */

const STORAGE_KEY = 'vt_data_v1';
const QUARTER_GOLD_GRAM_EQ = 1.75; // Plan sekmesinde "altın varlığı" başlangıcını gram'a çevirmek için kullanılan kaba katsayı
const CATEGORIES = ['Kira', 'Market', 'Ulaşım', 'Faturalar', 'Yeme-içme', 'Sağlık', 'Eğitim', 'Giyim', 'Teknoloji', 'Diğer'];

const TYPES = {
  gram_altin:   { label: 'Gram Altın',        unit: 'gr',   auto: true },
  ceyrek_altin: { label: 'Çeyrek Altın',      unit: 'adet', auto: true },
  gram_gumus:   { label: 'Gram Gümüş',        unit: 'gr',   auto: true },
  tl:           { label: 'TL Nakit/Mevduat',  unit: 'TL',   auto: true },
  usd:          { label: 'Dolar',             unit: '$',    auto: true },
  eur:          { label: 'Euro',              unit: '€',    auto: true },
  custom:       { label: 'Hisse/Fon/Kripto',  unit: 'adet', auto: false }
};

function defaultState() {
  return {
    assets: [],
    expensesSingle: [],
    expensesMonthly: {},   // "YYYY-MM::Kategori" -> tutar
    savingsHistory: {},    // "YYYY-MM" -> {tl, gram, goldPrice}
    expected: [],
    plan: { monthlySaving: 0, years: 5, goldGrowth: 15, savingGrowth: 0, targetGram: 0 },
    rates: { usd: 0, eur: 0, goldGram: 0, silverGram: 0, quarterGold: 0, updatedAt: null },
    settings: { includeSavingInExpected: false }
  };
}

let state = loadState();

// Düzenleme modu: hangi kaydın forma yüklenip güncellendiğini tutar (null = ekleme modu)
const editing = { asset: null, single: null, monthly: null, expected: null };

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    return Object.assign(defaultState(), parsed, {
      rates: Object.assign(defaultState().rates, parsed.rates || {}),
      plan: Object.assign(defaultState().plan, parsed.plan || {}),
      settings: Object.assign(defaultState().settings, parsed.settings || {})
    });
  } catch (e) {
    return defaultState();
  }
}

function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch (e) { /* depolama dolu / erişilemez — sessizce devam et */ }
}

/* ---------------------------------------------------------------------
   Yardımcılar
   --------------------------------------------------------------------- */

function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

// Türkçe ondalık girişini kabul eder ("1.234,56" veya "1234.56" veya "1234,56")
function parseNum(str) {
  if (str === null || str === undefined) return NaN;
  str = String(str).trim();
  if (str === '') return NaN;
  if (str.includes(',')) str = str.replace(/\./g, '').replace(',', '.');
  const n = parseFloat(str);
  return Number.isFinite(n) ? n : NaN;
}

function fmtNum(n, decimals) {
  if (decimals === undefined) decimals = 2;
  if (!Number.isFinite(n)) n = 0;
  return n.toLocaleString('tr-TR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function fmtDateTR(d) {
  return d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function todayISO() { return new Date().toISOString().slice(0, 10); }
function currentMonthKey() { return new Date().toISOString().slice(0, 7); }

const MONTH_NAMES_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
// "2026-08" -> "Ağustos 2026" (birikim geçmişi tablosunda ve gözlemlerde okunaklı ay adı için)
function monthLabelTR(key) {
  const [y, m] = key.split('-').map(Number);
  const name = MONTH_NAMES_TR[(m || 1) - 1] || key;
  return `${name} ${y}`;
}

function monthKeyOf(dateStr) { return dateStr.slice(0, 7); }

function monthsBetween(d1, d2) {
  // d1, d2: Date. Kesirli ay farkı (gün bazlı yaklaşım).
  const ms = d2.getTime() - d1.getTime();
  return ms / (1000 * 60 * 60 * 24 * 30.4368);
}

function flashInvalid(el) {
  if (!el) return;
  el.classList.add('invalid');
  setTimeout(() => el.classList.remove('invalid'), 1400);
}

/* ---------------------------------------------------------------------
   Hesaplamalar
   --------------------------------------------------------------------- */

function assetValueTRY(a, rates) {
  switch (a.type) {
    case 'gram_altin':   return a.amount * (rates.goldGram || 0);
    case 'ceyrek_altin': return a.amount * (rates.quarterGold || 0);
    case 'gram_gumus':   return a.amount * (rates.silverGram || 0);
    case 'tl':           return a.amount;
    case 'usd':          return a.amount * (rates.usd || 0);
    case 'eur':          return a.amount * (rates.eur || 0);
    case 'custom':       return a.amount * (a.unitPrice || 0);
    default:              return 0;
  }
}

function computeTotals() {
  const rates = state.rates;
  let totalTRY = 0;
  state.assets.forEach((a) => { totalTRY += assetValueTRY(a, rates); });
  return {
    totalTRY,
    totalUSD: rates.usd > 0 ? totalTRY / rates.usd : 0,
    totalEUR: rates.eur > 0 ? totalTRY / rates.eur : 0,
    totalGram: rates.goldGram > 0 ? totalTRY / rates.goldGram : 0
  };
}

function goldOnlyGram() {
  let g = 0;
  state.assets.forEach((a) => {
    if (a.type === 'gram_altin') g += a.amount;
    if (a.type === 'ceyrek_altin') g += a.amount * QUARTER_GOLD_GRAM_EQ;
  });
  return g;
}

function monthlyExpenseTotal(monthKey) {
  let sum = 0;
  state.expensesSingle.forEach((e) => { if (monthKeyOf(e.date) === monthKey) sum += e.amount; });
  Object.keys(state.expensesMonthly).forEach((k) => {
    if (k.startsWith(monthKey + '::')) sum += state.expensesMonthly[k];
  });
  return sum;
}

function allExpenseMonths() {
  const set = new Set();
  state.expensesSingle.forEach((e) => set.add(monthKeyOf(e.date)));
  Object.keys(state.expensesMonthly).forEach((k) => set.add(k.split('::')[0]));
  return Array.from(set).sort();
}

function averageMonthlyExpense() {
  const months = allExpenseMonths();
  if (!months.length) return 0;
  const total = months.reduce((s, m) => s + monthlyExpenseTotal(m), 0);
  return total / months.length;
}

function categoryTotalsForMonth(monthKey) {
  const totals = {};
  CATEGORIES.forEach((c) => { totals[c] = 0; });
  state.expensesSingle.forEach((e) => {
    if (monthKeyOf(e.date) === monthKey) totals[e.category] = (totals[e.category] || 0) + e.amount;
  });
  Object.keys(state.expensesMonthly).forEach((k) => {
    const [mk, cat] = k.split('::');
    if (mk === monthKey) totals[cat] = (totals[cat] || 0) + state.expensesMonthly[k];
  });
  return totals;
}

function sortedSavingsHistory() {
  return Object.keys(state.savingsHistory).sort().map((k) => Object.assign({ month: k }, state.savingsHistory[k]));
}

function averageMonthlyGramSaving() {
  const hist = sortedSavingsHistory();
  if (hist.length < 2) return 0;
  let sum = 0;
  for (let i = 1; i < hist.length; i++) sum += (hist[i].gram - hist[i - 1].gram);
  return sum / (hist.length - 1);
}

/* ---------------------------------------------------------------------
   SVG grafikler (bağımlılıksız, elle çizim)
   --------------------------------------------------------------------- */

function svgWrap(w, h, inner) {
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMinYMin meet">${inner}</svg>`;
}

function barChart(items, width) {
  width = width || 320;
  if (!items.length) return '<p class="empty-hint">Veri yok.</p>';
  const max = Math.max(...items.map((i) => Math.abs(i.value)), 1);
  const barH = 16, gap = 10, labelW = 78, top = 4;
  const chartW = width - labelW - 54;
  const h = items.length * (barH + gap) + top;
  let bars = '';
  items.forEach((it, i) => {
    const y = top + i * (barH + gap);
    const bw = max > 0 ? (Math.abs(it.value) / max) * chartW : 0;
    bars += `<text x="0" y="${y + barH - 4}" class="bar-label">${escapeHtml(it.label)}</text>`;
    bars += `<rect x="${labelW}" y="${y}" width="${Math.max(bw, 1)}" height="${barH}" fill="var(--cyan)" opacity="0.85" rx="2"></rect>`;
    bars += `<text x="${labelW + bw + 5}" y="${y + barH - 4}" class="bar-value">${fmtNum(it.value, 0)}</text>`;
  });
  return svgWrap(width, h, bars);
}

function lineChart(values, opts) {
  opts = opts || {};
  const width = opts.width || 320, height = opts.height || 130;
  const zeroLine = !!opts.zeroLine;
  const color = opts.color || 'var(--gold)';
  if (!values.length) return '<p class="empty-hint">Veri yok.</p>';
  const padL = 4, padR = 6, padT = 10, padB = 6;
  const chartW = width - padL - padR, chartH = height - padT - padB;
  let minY = Math.min(...values), maxY = Math.max(...values);
  if (zeroLine) { minY = Math.min(minY, 0); maxY = Math.max(maxY, 0); }
  if (minY === maxY) { minY -= 1; maxY += 1; }
  const range = maxY - minY;
  const n = values.length;
  const scaleX = n > 1 ? chartW / (n - 1) : 0;
  const toXY = (i, v) => [padL + i * scaleX, padT + chartH - ((v - minY) / range) * chartH];
  let pts = values.map((v, i) => toXY(i, v).join(',')).join(' ');
  let extra = '';
  if (zeroLine && minY < 0 && maxY > 0) {
    const zy = padT + chartH - ((0 - minY) / range) * chartH;
    extra += `<line x1="${padL}" y1="${zy}" x2="${width - padR}" y2="${zy}" stroke="var(--red)" stroke-width="1" stroke-dasharray="4,3" opacity="0.8"></line>`;
  }
  const dots = values.map((v, i) => {
    const [x, y] = toXY(i, v);
    return `<circle cx="${x}" cy="${y}" r="2.2" fill="${color}"></circle>`;
  }).join('');
  return svgWrap(width, height,
    `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2"></polyline>${dots}${extra}`);
}

/* ---------------------------------------------------------------------
   Render: Gösterge bankı
   --------------------------------------------------------------------- */

function renderGaugebank() {
  const t = computeTotals();
  document.getElementById('g-tl').textContent = fmtNum(t.totalTRY, 2);
  document.getElementById('g-usd').textContent = fmtNum(t.totalUSD, 2);
  document.getElementById('g-eur').textContent = fmtNum(t.totalEUR, 2);
  document.getElementById('g-gram').textContent = fmtNum(t.totalGram, 2);

  const dot = document.getElementById('freshness-dot');
  const txt = document.getElementById('freshness-text');
  dot.className = 'dot';
  if (!state.rates.updatedAt) {
    txt.textContent = 'KUR HİÇ GÜNCELLENMEDİ';
  } else {
    const ageMs = Date.now() - state.rates.updatedAt;
    const hours = ageMs / 3600000;
    if (hours < 24) { dot.classList.add('fresh'); txt.textContent = 'KUR TAZE'; }
    else if (hours < 24 * 7) { dot.classList.add('stale'); txt.textContent = 'KUR ORTA YAŞTA'; }
    else { dot.classList.add('old'); txt.textContent = 'KUR ESKİ'; }
  }
}

/* ---------------------------------------------------------------------
   Render: Varlık
   --------------------------------------------------------------------- */

function renderVarlik() {
  const tbody = document.querySelector('#tbl-varlik tbody');
  const t = computeTotals();
  tbody.innerHTML = '';
  state.assets.forEach((a) => {
    const val = assetValueTRY(a, state.rates);
    const pct = t.totalTRY > 0 ? (val / t.totalTRY) * 100 : 0;
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${escapeHtml(a.name)}</td>
      <td>${TYPES[a.type].label}</td>
      <td>${fmtNum(a.amount, a.type === 'ceyrek_altin' || a.type === 'custom' ? 0 : 2)} ${TYPES[a.type].unit}</td>
      <td class="v gold">${fmtNum(val, 2)}</td>
      <td>${fmtNum(pct, 1)}%</td>
      <td><div class="row-actions">
        <button class="edit-btn" data-edit-asset="${a.id}">✎</button>
        <button class="del-btn" data-del-asset="${a.id}">×</button>
      </div></td>`;
    if (editing.asset === a.id) tr.classList.add('row-editing');
    tbody.appendChild(tr);
  });
  document.getElementById('varlik-empty').style.display = state.assets.length ? 'none' : 'block';
}

/* ---------------------------------------------------------------------
   Render: Harcama
   --------------------------------------------------------------------- */

function populateCategorySelects() {
  ['h-kategori', 'ha-kategori'].forEach((id) => {
    const sel = document.getElementById(id);
    if (sel.options.length) return;
    CATEGORIES.forEach((c) => {
      const opt = document.createElement('option');
      opt.value = c; opt.textContent = c;
      sel.appendChild(opt);
    });
  });
}

function renderHarcama() {
  const tbSingle = document.querySelector('#tbl-harcama-tek tbody');
  tbSingle.innerHTML = '';
  const singleSorted = [...state.expensesSingle].sort((a, b) => b.date.localeCompare(a.date));
  singleSorted.forEach((e) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${fmtDateTR(new Date(e.date))}</td>
      <td>${escapeHtml(e.category)}</td>
      <td>${escapeHtml(e.description || '')}</td>
      <td>${fmtNum(e.amount, 2)}</td>
      <td><div class="row-actions">
        <button class="edit-btn" data-edit-single="${e.id}">✎</button>
        <button class="del-btn" data-del-single="${e.id}">×</button>
      </div></td>`;
    if (editing.single === e.id) tr.classList.add('row-editing');
    tbSingle.appendChild(tr);
  });
  document.getElementById('harcama-tek-empty').style.display = state.expensesSingle.length ? 'none' : 'block';

  const tbMonthly = document.querySelector('#tbl-harcama-ay tbody');
  tbMonthly.innerHTML = '';
  const keys = Object.keys(state.expensesMonthly).sort().reverse();
  keys.forEach((k) => {
    const [mk, cat] = k.split('::');
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${mk}</td>
      <td>${escapeHtml(cat)}</td>
      <td>${fmtNum(state.expensesMonthly[k], 2)}</td>
      <td><div class="row-actions">
        <button class="edit-btn" data-edit-monthly="${escapeHtml(k)}">✎</button>
        <button class="del-btn" data-del-monthly="${escapeHtml(k)}">×</button>
      </div></td>`;
    if (editing.monthly === k) tr.classList.add('row-editing');
    tbMonthly.appendChild(tr);
  });
  document.getElementById('harcama-ay-empty').style.display = keys.length ? 'none' : 'block';

  // Dönem özeti
  const donemAyEl = document.getElementById('donem-ay');
  if (!donemAyEl.value) donemAyEl.value = currentMonthKey();
  const mk = donemAyEl.value;
  const total = monthlyExpenseTotal(mk);
  const gram = state.rates.goldGram > 0 ? total / state.rates.goldGram : 0;
  const avg = averageMonthlyExpense();
  const catTotals = categoryTotalsForMonth(mk);

  document.getElementById('donem-ozet').innerHTML = `
    <div class="kv-row"><span class="k">Dönem Toplamı</span><span class="v gold">${fmtNum(total, 2)} TL</span></div>
    <div class="kv-row"><span class="k">Gram Altın Karşılığı</span><span class="v cyan">${fmtNum(gram, 2)} gr</span></div>
    <div class="kv-row"><span class="k">Aylık Ortalama (tüm dönem)</span><span class="v">${fmtNum(avg, 2)} TL</span></div>`;

  const items = CATEGORIES.map((c) => ({ label: c, value: catTotals[c] || 0 })).filter((i) => i.value > 0)
    .sort((a, b) => b.value - a.value);
  document.getElementById('donem-grafik').innerHTML = barChart(items);
}

/* ---------------------------------------------------------------------
   Render: Aylık birikim geçmişi (Plan sekmesi içinde)
   --------------------------------------------------------------------- */

function renderBirikim() {
  const hist = sortedSavingsHistory();
  const tbody = document.querySelector('#tbl-birikim tbody');
  tbody.innerHTML = '';
  hist.forEach((h, i) => {
    const prev = i > 0 ? hist[i - 1] : null;
    const delta = prev ? h.gram - prev.gram : null;
    const deltaTxt = delta === null ? '—' : (delta >= 0 ? '+' : '') + fmtNum(delta, 2);
    const deltaClass = delta === null ? '' : (delta >= 0 ? 'v green' : 'v red');
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${monthLabelTR(h.month)}</td>
      <td>${fmtNum(h.tl, 2)}</td>
      <td class="v gold">${fmtNum(h.gram, 2)}</td>
      <td class="${deltaClass}">${deltaTxt}</td>`;
    tbody.appendChild(tr);
  });
  document.getElementById('birikim-empty').style.display = hist.length ? 'none' : 'block';
  document.getElementById('birikim-grafik').innerHTML = lineChart(hist.map((h) => h.gram), { color: 'var(--gold)' });

  // "Bu ay ne oldu": TL değişimini fiyat artışı / gerçek katkı olarak ayrıştıran anlatı.
  const list = document.getElementById('birikim-yorum');
  if (list) {
    list.innerHTML = '';
    birikimOzetGozlemleri().forEach((o) => {
      const li = document.createElement('li');
      if (o.cls) li.className = o.cls;
      li.textContent = o.text;
      list.appendChild(li);
    });
  }
}

/* ---------------------------------------------------------------------
   Render: Beklenen Harcamalar
   --------------------------------------------------------------------- */

function renderBeklenen() {
  const t = computeTotals();
  const includeSaving = document.getElementById('b-dahil-et').checked;
  state.settings.includeSavingInExpected = includeSaving;

  const sorted = [...state.expected].sort((a, b) => a.date.localeCompare(b.date));
  const avgGramSaving = averageMonthlyGramSaving();
  const goldPrice = state.rates.goldGram || 0;
  const avgSavingTRY = avgGramSaving * goldPrice;

  let runningTRY = t.totalTRY;
  let runningGram = t.totalGram;
  let prevDate = new Date();
  const tbody = document.querySelector('#tbl-beklenen tbody');
  tbody.innerHTML = '';
  const curve = [runningTRY];

  sorted.forEach((item) => {
    const itemDate = new Date(item.date);
    if (includeSaving && avgSavingTRY !== 0) {
      const months = Math.max(0, monthsBetween(prevDate, itemDate));
      runningTRY += avgSavingTRY * months;
      runningGram += avgGramSaving * months;
    }
    runningTRY -= item.amount;
    runningGram -= goldPrice > 0 ? item.amount / goldPrice : 0;
    prevDate = itemDate;
    curve.push(runningTRY);

    const tr = document.createElement('tr');
    const cls = runningTRY < 0 ? 'v red' : 'v';
    tr.innerHTML = `
      <td>${escapeHtml(item.name)}</td>
      <td>${fmtDateTR(itemDate)}</td>
      <td>${fmtNum(item.amount, 2)}</td>
      <td class="${cls}">${fmtNum(runningTRY, 2)}</td>
      <td class="${cls}">${fmtNum(runningGram, 2)}</td>
      <td><div class="row-actions">
        <button class="edit-btn" data-edit-expected="${item.id}">✎</button>
        <button class="del-btn" data-del-expected="${item.id}">×</button>
      </div></td>`;
    if (editing.expected === item.id) tr.classList.add('row-editing');
    tbody.appendChild(tr);
  });
  document.getElementById('beklenen-empty').style.display = sorted.length ? 'none' : 'block';

  const totalExpected = sorted.reduce((s, i) => s + i.amount, 0);
  const pct = t.totalTRY > 0 ? (totalExpected / t.totalTRY) * 100 : 0;
  const avgExpense = averageMonthlyExpense();
  const monthsLeft = (runningTRY > 0 && avgExpense > 0) ? runningTRY / avgExpense : null;

  document.getElementById('beklenen-ozet').innerHTML = `
    <div class="kv-row"><span class="k">Toplam Beklenen</span><span class="v gold">${fmtNum(totalExpected, 2)} TL</span></div>
    <div class="kv-row"><span class="k">Mevcut Varlığın Yüzdesi</span><span class="v">${fmtNum(pct, 1)}%</span></div>
    <div class="kv-row"><span class="k">Hepsi Sonrası Kalan (TL)</span><span class="${runningTRY < 0 ? 'v red' : 'v green'}">${fmtNum(runningTRY, 2)}</span></div>
    <div class="kv-row"><span class="k">Hepsi Sonrası Kalan (gram)</span><span class="${runningGram < 0 ? 'v red' : 'v gold'}">${fmtNum(runningGram, 2)}</span></div>
    <div class="kv-row"><span class="k">Mevcut Tempoyla Yeter</span><span class="v cyan">${monthsLeft === null ? '—' : fmtNum(monthsLeft, 1) + ' ay'}</span></div>`;

  document.getElementById('beklenen-grafik').innerHTML = lineChart(curve, { zeroLine: true, color: 'var(--cyan)' });
}

/* ---------------------------------------------------------------------
   Render: Plan
   --------------------------------------------------------------------- */

function renderPlan() {
  const p = state.plan;
  document.getElementById('p-aylik').value = p.monthlySaving || '';
  document.getElementById('p-sure').value = p.years || '';
  document.getElementById('p-altin-artis').value = p.goldGrowth || '';
  document.getElementById('p-birikim-artis').value = p.savingGrowth || '';
  document.getElementById('p-hedef').value = p.targetGram || '';

  const goldPrice0 = state.rates.goldGram;
  if (!goldPrice0) {
    document.getElementById('plan-sonuc').innerHTML = '<p class="empty-hint">Hesaplamak için Kur sekmesinden gram altın fiyatı girin.</p>';
    document.getElementById('plan-grafik').innerHTML = '';
    return;
  }

  const startGram = goldOnlyGram();
  const months = Math.max(1, Math.round((p.years || 0) * 12));
  const monthlyGoldGrowth = Math.pow(1 + (p.goldGrowth || 0) / 100, 1 / 12) - 1;
  const monthlySavingGrowth = Math.pow(1 + (p.savingGrowth || 0) / 100, 1 / 12) - 1;

  let gram = startGram, price = goldPrice0, saving = p.monthlySaving || 0, totalSpent = 0;
  let targetMonth = null;
  const series = [gram];
  for (let m = 1; m <= months; m++) {
    price = price * (1 + monthlyGoldGrowth);
    if (m > 1) saving = saving * (1 + monthlySavingGrowth);
    const bought = price > 0 ? saving / price : 0;
    gram += bought;
    totalSpent += saving;
    series.push(gram);
    if (targetMonth === null && p.targetGram > 0 && gram >= p.targetGram) targetMonth = m;
  }

  const valueToday = gram * goldPrice0;
  const valueFuture = gram * price;
  let targetTxt = '—';
  if (p.targetGram > 0) {
    targetTxt = targetMonth === null
      ? `${months} ayda ulaşılamıyor`
      : `${Math.floor(targetMonth / 12)} yıl ${targetMonth % 12} ay`;
  }

  document.getElementById('plan-sonuc').innerHTML = `
    <div class="kv-row"><span class="k">Başlangıç (şu anki gram/çeyrek altınınız)</span><span class="v gold">${fmtNum(startGram, 2)} gr</span></div>
    <div class="kv-row"><span class="k">${p.years} Yıl Sonra Toplam Gram</span><span class="v gold">${fmtNum(gram, 2)} gr</span></div>
    <div class="kv-row"><span class="k">Bugünün Parasıyla Değeri (${fmtNum(goldPrice0, 0)} TL/gr'dan)</span><span class="v">${fmtNum(valueToday, 2)} TL</span></div>
    <div class="kv-row"><span class="k">O Günkü Beklenen Fiyatla Değeri</span><span class="v">${fmtNum(valueFuture, 2)} TL</span></div>
    <div class="kv-row"><span class="k">Bu Süre Boyunca Cepten Çıkan Toplam</span><span class="v cyan">${fmtNum(totalSpent, 2)} TL</span></div>
    <div class="kv-row"><span class="k">Hedefe (${fmtNum(p.targetGram || 0, 2)} gr) Ulaşma Süresi</span><span class="v">${targetTxt}</span></div>
    <p class="hint">"Bugünün Parasıyla Değeri" enflasyondan arındırılmış gerçek kazancınızı, "O Günkü Beklenen Fiyatla Değeri" ise altın varsayılan oranda pahalanırsa o tarihte kaç TL edeceğini gösterir.</p>`;

  document.getElementById('plan-grafik').innerHTML = lineChart(series, { color: 'var(--gold)' });
}

/* ---------------------------------------------------------------------
   Render: Kur
   --------------------------------------------------------------------- */

function renderKur() {
  const r = state.rates;
  const setIfNotFocused = (id, val) => {
    const el = document.getElementById(id);
    if (document.activeElement !== el) el.value = val ? fmtNum(val, 2) : '';
  };
  setIfNotFocused('k-usd', r.usd);
  setIfNotFocused('k-eur', r.eur);
  setIfNotFocused('k-gram', r.goldGram);
  setIfNotFocused('k-gumus', r.silverGram);
  setIfNotFocused('k-ceyrek', r.quarterGold);

  const el = document.getElementById('kur-guncellenme');
  el.textContent = r.updatedAt
    ? `Son güncelleme: ${fmtDateTR(new Date(r.updatedAt))} ${new Date(r.updatedAt).toLocaleTimeString('tr-TR')}`
    : 'Hiç güncellenmedi.';
}

/* ---------------------------------------------------------------------
   Render: Durum + Yorumlar
   --------------------------------------------------------------------- */

// "Bu ay ne oldu" anlatısı: TL toplamdaki değişimi fiyat artışı / gerçek katkı
// olarak ayrıştırır. Hem Durum sekmesindeki yorumlarda hem Plan sekmesindeki
// birikim geçmişi panelinde kullanılır (bkz. isterler.md madde 3 ve 7).
function birikimOzetGozlemleri() {
  const obs = [];
  const hist = sortedSavingsHistory();
  if (hist.length < 2) {
    if (hist.length === 1) {
      obs.push({ cls: '', text: `İlk kayıt alındı: ${monthLabelTR(hist[0].month)}, ${fmtNum(hist[0].gram, 2)} gr. Karşılaştırma için gelecek ay tekrar "Bu Ayı Kaydet" deyin.` });
    }
    return obs;
  }
  const last = hist[hist.length - 1], prev = hist[hist.length - 2];
  const deltaGram = last.gram - prev.gram;
  const deltaTL = last.tl - prev.tl;
  const savingPartTL = deltaGram * last.goldPrice;
  const pricePartTL = deltaTL - savingPartTL;
  const dir = deltaGram >= 0 ? 'good' : 'warn';
  obs.push({
    cls: dir,
    text: `${monthLabelTR(prev.month)} → ${monthLabelTR(last.month)}: gram varlığınız ${deltaGram >= 0 ? '+' : ''}${fmtNum(deltaGram, 2)} gr değişti ` +
      `(${monthLabelTR(prev.month)} sonunda ${fmtNum(prev.gram, 2)} gr, ${monthLabelTR(last.month)} sonunda ${fmtNum(last.gram, 2)} gr). ` +
      `TL toplamındaki ${fmtNum(deltaTL, 0)} TL'lik değişimin ${fmtNum(pricePartTL, 0)} TL'si altın fiyatının artmasından, ${fmtNum(savingPartTL, 0)} TL'si sizin gerçekten eklediğinizden geliyor.`
  });

  if (hist.length >= 3) {
    const prev2 = hist[hist.length - 3];
    const prevDeltaGram = prev.gram - prev2.gram;
    if (Math.abs(prevDeltaGram) > 0.0001) {
      const faster = Math.abs(deltaGram) > Math.abs(prevDeltaGram);
      obs.push({ cls: faster ? 'good' : 'warn', text: `Birikim hızınız önceki döneme göre ${faster ? 'arttı' : 'yavaşladı'} (${fmtNum(prevDeltaGram, 2)} gr → ${fmtNum(deltaGram, 2)} gr).` });
    }
  }
  return obs;
}

function buildObservations() {
  const obs = [];
  const t = computeTotals();

  // 1. Varlık dağılımı yoğunlaşma
  if (state.assets.length && t.totalTRY > 0) {
    let maxA = null, maxPct = 0;
    state.assets.forEach((a) => {
      const pct = (assetValueTRY(a, state.rates) / t.totalTRY) * 100;
      if (pct > maxPct) { maxPct = pct; maxA = a; }
    });
    if (maxA && maxPct >= 50) {
      obs.push({ cls: 'warn', text: `Varlığınızın %${fmtNum(maxPct, 0)}'i tek kalemde: "${escapeHtml(maxA.name)}". Yoğunlaşma riski olabilir.` });
    }
  }

  // 2 & 3. Birikim geçmişi
  obs.push(...birikimOzetGozlemleri());

  // 4 & 5. Bu ayki harcama
  const thisMonth = currentMonthKey();
  const thisTotal = monthlyExpenseTotal(thisMonth);
  const avg = averageMonthlyExpense();
  if (thisTotal > 0 || avg > 0) {
    const cmp = avg > 0 ? (thisTotal > avg ? 'üzerinde' : 'altında') : null;
    let text = `Bu ay ${fmtNum(thisTotal, 2)} TL harcadınız`;
    if (cmp) text += `, bu ortalamanın ${cmp} (ortalama ${fmtNum(avg, 2)} TL)`;
    if (state.rates.goldGram > 0) text += `. Bu ${fmtNum(thisTotal / state.rates.goldGram, 2)} gram altına denk geliyor.`;
    else text += '.';
    obs.push({ cls: avg > 0 && thisTotal > avg ? 'warn' : 'gold', text });
  }

  // 6. Beklenen harcamalar
  if (state.expected.length && t.totalTRY > 0) {
    const totalExpected = state.expected.reduce((s, i) => s + i.amount, 0);
    const pct = (totalExpected / t.totalTRY) * 100;
    const remaining = t.totalTRY - totalExpected;
    obs.push({
      cls: remaining < 0 ? 'warn' : 'gold',
      text: `Beklenen harcamalarınız mevcut varlığınızın %${fmtNum(pct, 1)}'ini götürüyor. Hepsi gerçekleşirse ${fmtNum(remaining, 2)} TL kalır.`
    });
  }

  // 7. Plan varsayımları
  const p = state.plan;
  if ((p.goldGrowth && p.goldGrowth > 30) || (p.savingGrowth && p.savingGrowth > 50)) {
    obs.push({ cls: 'warn', text: 'Plandaki yıllık artış varsayımları oldukça iyimser görünüyor; sonuçları temkinli yorumlayın.' });
  }

  if (!obs.length) obs.push({ cls: '', text: 'Henüz yorum üretecek yeterli veri yok. Varlık, harcama ve kur girdikçe burası dolacak.' });
  return obs;
}

function renderDurum() {
  const t = computeTotals();
  document.getElementById('durum-ozet').innerHTML = `
    <div class="kv-row"><span class="k">Toplam Varlık (TL)</span><span class="v gold">${fmtNum(t.totalTRY, 2)}</span></div>
    <div class="kv-row"><span class="k">Toplam Varlık (USD)</span><span class="v cyan">${fmtNum(t.totalUSD, 2)}</span></div>
    <div class="kv-row"><span class="k">Toplam Varlık (EUR)</span><span class="v cyan">${fmtNum(t.totalEUR, 2)}</span></div>
    <div class="kv-row"><span class="k">Toplam Varlık (gram altın)</span><span class="v gold">${fmtNum(t.totalGram, 2)}</span></div>
    <div class="kv-row"><span class="k">Kalem Sayısı</span><span class="v">${state.assets.length}</span></div>`;

  const list = document.getElementById('durum-yorumlar');
  list.innerHTML = '';
  buildObservations().forEach((o) => {
    const li = document.createElement('li');
    if (o.cls) li.className = o.cls;
    li.textContent = o.text;
    list.appendChild(li);
  });
}

/* ---------------------------------------------------------------------
   renderAll
   --------------------------------------------------------------------- */

function renderAll() {
  renderGaugebank();
  renderVarlik();
  renderHarcama();
  renderBirikim();
  renderBeklenen();
  renderPlan();
  renderKur();
  renderDurum();
}

/* ---------------------------------------------------------------------
   Kur servisleri (best-effort, sessiz başarısızlık)
   --------------------------------------------------------------------- */

// GenelPara: dolar, euro, gram altın, gram gümüş ve çeyrek altının gerçek
// piyasa fiyatını veren açık, anahtar gerektirmeyen bir Türkiye finans servisi.
// (Not: bu uygulama daha önce finans.truncgil.com kullanıyordu; o servis
// kalıcı olarak boş yanıt döner hale geldiği için genelpara.com'a geçildi.)
async function fetchGenelpara() {
  const mid = (o) => {
    const a = o ? Number(String(o.alis).replace(',', '.')) : NaN;
    const s = o ? Number(String(o.satis).replace(',', '.')) : NaN;
    return (Number.isFinite(a) && Number.isFinite(s)) ? (a + s) / 2 : null;
  };
  const [dovizRes, altinRes] = await Promise.all([
    fetch('https://api.genelpara.com/json/?list=doviz&sembol=all'),
    fetch('https://api.genelpara.com/json/?list=altin&sembol=all')
  ]);
  const doviz = await dovizRes.json();
  const altin = await altinRes.json();
  const out = {
    usd: mid(doviz.data && doviz.data.USD),
    eur: mid(doviz.data && doviz.data.EUR),
    goldGram: mid(altin.data && altin.data.GA),
    silverGram: mid(altin.data && altin.data.GAG),
    quarterGold: mid(altin.data && altin.data.C)
  };
  if (!out.usd && !out.goldGram) throw new Error('kur verisi yok');
  return out;
}

async function updateRatesFromNetwork() {
  const statusEl = document.getElementById('kur-durum');
  statusEl.textContent = 'Güncelleniyor…';
  let anySuccess = false;
  try {
    const r = await fetchGenelpara();
    Object.keys(r).forEach((k) => { if (r[k]) { state.rates[k] = r[k]; anySuccess = true; } });
  } catch (e) { /* sessizce yut, elle giriş geçerliliğini korur */ }

  if (anySuccess) state.rates.updatedAt = Date.now();
  save();
  renderAll();
  statusEl.textContent = anySuccess ? 'Güncellendi.' : 'Servislere ulaşılamadı (çevrimdışı?). Elle girebilirsiniz.';
}

/* ---------------------------------------------------------------------
   Sekme geçişi
   --------------------------------------------------------------------- */

function switchTab(name) {
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.dataset.view === name));
  renderAll();
}

/* ---------------------------------------------------------------------
   Olay bağlama
   --------------------------------------------------------------------- */

/* ---------------------------------------------------------------------
   Tema (aydınlık / koyu)
   --------------------------------------------------------------------- */

function effectiveTheme() {
  const forced = document.documentElement.getAttribute('data-theme');
  if (forced === 'dark' || forced === 'light') return forced;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function updateThemeToggleIcon() {
  const btn = document.getElementById('theme-toggle');
  if (!btn) return;
  const dark = effectiveTheme() === 'dark';
  btn.textContent = dark ? '☀️' : '🌙';
  const meta = document.getElementById('meta-theme-color');
  if (meta) meta.setAttribute('content', dark ? '#191919' : '#ffffff');
}

function initThemeToggle() {
  updateThemeToggleIcon();
  document.getElementById('theme-toggle').addEventListener('click', () => {
    const next = effectiveTheme() === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('vt_theme', next); } catch (e) {}
    updateThemeToggleIcon();
  });
  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (!document.documentElement.getAttribute('data-theme')) updateThemeToggleIcon();
    });
  }
}

function init() {
  initThemeToggle();
  populateCategorySelects();
  document.getElementById('h-tarih').value = todayISO();
  document.getElementById('ha-ay').value = currentMonthKey();
  document.getElementById('donem-ay').value = currentMonthKey();
  document.getElementById('b-dahil-et').checked = !!state.settings.includeSavingInExpected;

  document.getElementById('tabbar').addEventListener('click', (e) => {
    const btn = e.target.closest('.tab');
    if (btn) switchTab(btn.dataset.tab);
  });

  // Varlık türü değişince birim fiyat alanını göster/gizle
  document.getElementById('v-tur').addEventListener('change', (e) => {
    document.getElementById('v-fiyat-wrap').classList.toggle('hidden', e.target.value !== 'custom');
  });

  // --- Varlık ekle / düzenle ---
  document.getElementById('form-varlik').addEventListener('submit', (e) => {
    e.preventDefault();
    const nameEl = document.getElementById('v-ad');
    const typeEl = document.getElementById('v-tur');
    const amountEl = document.getElementById('v-miktar');
    const priceEl = document.getElementById('v-fiyat');
    const name = nameEl.value.trim();
    const type = typeEl.value;
    const amount = parseNum(amountEl.value);
    if (!name) { flashInvalid(nameEl); return; }
    if (!Number.isFinite(amount) || amount <= 0) { flashInvalid(amountEl); return; }
    let unitPrice = 0;
    if (type === 'custom') {
      unitPrice = parseNum(priceEl.value);
      if (!Number.isFinite(unitPrice) || unitPrice <= 0) { flashInvalid(priceEl); return; }
    }
    if (editing.asset) {
      const a = state.assets.find((x) => x.id === editing.asset);
      if (a) Object.assign(a, { name, type, amount, unitPrice });
      cancelEditAsset();
    } else {
      state.assets.push({ id: uid(), name, type, amount, unitPrice });
    }
    save(); renderAll();
    e.target.reset();
    document.getElementById('v-fiyat-wrap').classList.add('hidden');
  });

  function startEditAsset(id) {
    const a = state.assets.find((x) => x.id === id);
    if (!a) return;
    editing.asset = id;
    document.getElementById('v-ad').value = a.name;
    document.getElementById('v-tur').value = a.type;
    document.getElementById('v-miktar').value = fmtNum(a.amount, a.type === 'ceyrek_altin' || a.type === 'custom' ? 0 : 2);
    document.getElementById('v-fiyat').value = a.unitPrice ? fmtNum(a.unitPrice, 2) : '';
    document.getElementById('v-fiyat-wrap').classList.toggle('hidden', a.type !== 'custom');
    document.getElementById('v-submit').textContent = 'Güncelle';
    document.getElementById('v-cancel').classList.remove('hidden');
    document.getElementById('v-ad').focus();
    renderVarlik();
  }
  function cancelEditAsset() {
    editing.asset = null;
    document.getElementById('form-varlik').reset();
    document.getElementById('v-fiyat-wrap').classList.add('hidden');
    document.getElementById('v-submit').textContent = 'Ekle';
    document.getElementById('v-cancel').classList.add('hidden');
    renderVarlik();
  }
  document.getElementById('v-cancel').addEventListener('click', cancelEditAsset);

  document.querySelector('#tbl-varlik tbody').addEventListener('click', (e) => {
    const editId = e.target.dataset.editAsset;
    if (editId) { startEditAsset(editId); return; }
    const id = e.target.dataset.delAsset;
    if (!id) return;
    state.assets = state.assets.filter((a) => a.id !== id);
    if (editing.asset === id) cancelEditAsset();
    save(); renderAll();
  });

  // --- Harcama: tek kalem ekle / düzenle ---
  document.getElementById('form-harcama-tek').addEventListener('submit', (e) => {
    e.preventDefault();
    const dateEl = document.getElementById('h-tarih');
    const catEl = document.getElementById('h-kategori');
    const descEl = document.getElementById('h-aciklama');
    const amtEl = document.getElementById('h-tutar');
    const amount = parseNum(amtEl.value);
    if (!dateEl.value) { flashInvalid(dateEl); return; }
    if (!Number.isFinite(amount) || amount <= 0) { flashInvalid(amtEl); return; }
    if (editing.single) {
      const x = state.expensesSingle.find((i) => i.id === editing.single);
      if (x) Object.assign(x, { date: dateEl.value, category: catEl.value, description: descEl.value.trim(), amount });
      cancelEditSingle();
    } else {
      state.expensesSingle.push({ id: uid(), date: dateEl.value, category: catEl.value, description: descEl.value.trim(), amount });
      e.target.reset();
      dateEl.value = todayISO();
    }
    save(); renderAll();
  });

  function startEditSingle(id) {
    const x = state.expensesSingle.find((i) => i.id === id);
    if (!x) return;
    editing.single = id;
    document.getElementById('h-tarih').value = x.date;
    document.getElementById('h-kategori').value = x.category;
    document.getElementById('h-aciklama').value = x.description || '';
    document.getElementById('h-tutar').value = fmtNum(x.amount, 2);
    document.getElementById('h-submit').textContent = 'Güncelle';
    document.getElementById('h-cancel').classList.remove('hidden');
    renderHarcama();
  }
  function cancelEditSingle() {
    editing.single = null;
    document.getElementById('form-harcama-tek').reset();
    document.getElementById('h-tarih').value = todayISO();
    document.getElementById('h-submit').textContent = 'Ekle';
    document.getElementById('h-cancel').classList.add('hidden');
    renderHarcama();
  }
  document.getElementById('h-cancel').addEventListener('click', cancelEditSingle);

  document.querySelector('#tbl-harcama-tek tbody').addEventListener('click', (e) => {
    const editId = e.target.dataset.editSingle;
    if (editId) { startEditSingle(editId); return; }
    const id = e.target.dataset.delSingle;
    if (!id) return;
    state.expensesSingle = state.expensesSingle.filter((x) => x.id !== id);
    if (editing.single === id) cancelEditSingle();
    save(); renderAll();
  });

  // --- Harcama: aylık kategori toplamı ekle / düzenle ---
  document.getElementById('form-harcama-ay').addEventListener('submit', (e) => {
    e.preventDefault();
    const monthEl = document.getElementById('ha-ay');
    const catEl = document.getElementById('ha-kategori');
    const amtEl = document.getElementById('ha-tutar');
    const amount = parseNum(amtEl.value);
    if (!monthEl.value) { flashInvalid(monthEl); return; }
    if (!Number.isFinite(amount) || amount < 0) { flashInvalid(amtEl); return; }
    if (editing.monthly && editing.monthly !== `${monthEl.value}::${catEl.value}`) delete state.expensesMonthly[editing.monthly];
    const key = `${monthEl.value}::${catEl.value}`;
    if (amount === 0) delete state.expensesMonthly[key];
    else state.expensesMonthly[key] = amount;
    if (editing.monthly) cancelEditMonthly(); else amtEl.value = '';
    save(); renderAll();
  });

  function startEditMonthly(key) {
    const [mk, cat] = key.split('::');
    editing.monthly = key;
    document.getElementById('ha-ay').value = mk;
    document.getElementById('ha-kategori').value = cat;
    document.getElementById('ha-tutar').value = fmtNum(state.expensesMonthly[key], 2);
    document.getElementById('ha-submit').textContent = 'Güncelle';
    document.getElementById('ha-cancel').classList.remove('hidden');
    renderHarcama();
  }
  function cancelEditMonthly() {
    editing.monthly = null;
    document.getElementById('ha-ay').value = currentMonthKey();
    document.getElementById('ha-tutar').value = '';
    document.getElementById('ha-submit').textContent = 'Kaydet';
    document.getElementById('ha-cancel').classList.add('hidden');
    renderHarcama();
  }
  document.getElementById('ha-cancel').addEventListener('click', cancelEditMonthly);

  document.querySelector('#tbl-harcama-ay tbody').addEventListener('click', (e) => {
    const editKey = e.target.dataset.editMonthly;
    if (editKey) { startEditMonthly(editKey); return; }
    const key = e.target.dataset.delMonthly;
    if (!key) return;
    delete state.expensesMonthly[key];
    if (editing.monthly === key) cancelEditMonthly();
    save(); renderAll();
  });

  document.getElementById('donem-ay').addEventListener('change', renderHarcama);

  // --- Beklenen harcama ekle / düzenle ---
  document.getElementById('form-beklenen').addEventListener('submit', (e) => {
    e.preventDefault();
    const nameEl = document.getElementById('b-ad');
    const dateEl = document.getElementById('b-tarih');
    const amtEl = document.getElementById('b-tutar');
    const name = nameEl.value.trim();
    const amount = parseNum(amtEl.value);
    if (!name) { flashInvalid(nameEl); return; }
    if (!dateEl.value) { flashInvalid(dateEl); return; }
    if (!Number.isFinite(amount) || amount <= 0) { flashInvalid(amtEl); return; }
    if (editing.expected) {
      const x = state.expected.find((i) => i.id === editing.expected);
      if (x) Object.assign(x, { name, date: dateEl.value, amount });
      cancelEditExpected();
    } else {
      state.expected.push({ id: uid(), name, date: dateEl.value, amount });
      e.target.reset();
    }
    save(); renderAll();
  });

  function startEditExpected(id) {
    const x = state.expected.find((i) => i.id === id);
    if (!x) return;
    editing.expected = id;
    document.getElementById('b-ad').value = x.name;
    document.getElementById('b-tarih').value = x.date;
    document.getElementById('b-tutar').value = fmtNum(x.amount, 2);
    document.getElementById('b-submit').textContent = 'Güncelle';
    document.getElementById('b-cancel').classList.remove('hidden');
    renderBeklenen();
  }
  function cancelEditExpected() {
    editing.expected = null;
    document.getElementById('form-beklenen').reset();
    document.getElementById('b-submit').textContent = 'Ekle';
    document.getElementById('b-cancel').classList.add('hidden');
    renderBeklenen();
  }
  document.getElementById('b-cancel').addEventListener('click', cancelEditExpected);

  document.querySelector('#tbl-beklenen tbody').addEventListener('click', (e) => {
    const editId = e.target.dataset.editExpected;
    if (editId) { startEditExpected(editId); return; }
    const id = e.target.dataset.delExpected;
    if (!id) return;
    state.expected = state.expected.filter((x) => x.id !== id);
    if (editing.expected === id) cancelEditExpected();
    save(); renderAll();
  });

  document.getElementById('b-dahil-et').addEventListener('change', () => {
    state.settings.includeSavingInExpected = document.getElementById('b-dahil-et').checked;
    save(); renderBeklenen();
  });

  // --- Bu ayı kaydet ---
  document.getElementById('btn-bu-ay-kaydet').addEventListener('click', () => {
    const t = computeTotals();
    const key = currentMonthKey();
    state.savingsHistory[key] = { tl: t.totalTRY, gram: t.totalGram, goldPrice: state.rates.goldGram };
    save(); renderAll();
  });

  // --- Plan ---
  document.getElementById('form-plan').addEventListener('submit', (e) => {
    e.preventDefault();
    const fields = [
      ['p-aylik', 'monthlySaving', 0],
      ['p-sure', 'years', 0.1],
      ['p-altin-artis', 'goldGrowth', -100],
      ['p-birikim-artis', 'savingGrowth', -100],
      ['p-hedef', 'targetGram', 0]
    ];
    const vals = {};
    for (const [id, key, min] of fields) {
      const el = document.getElementById(id);
      const v = parseNum(el.value);
      if (!Number.isFinite(v) || v < min) { flashInvalid(el); return; }
      vals[key] = v;
    }
    Object.assign(state.plan, vals);
    save(); renderPlan();
  });

  // --- Kur ---
  document.getElementById('btn-kur-guncelle').addEventListener('click', () => {
    updateRatesFromNetwork().catch(() => {});
  });

  document.getElementById('form-kur').addEventListener('submit', (e) => {
    e.preventDefault();
    const map = { 'k-usd': 'usd', 'k-eur': 'eur', 'k-gram': 'goldGram', 'k-gumus': 'silverGram', 'k-ceyrek': 'quarterGold' };
    const vals = {};
    for (const id in map) {
      const el = document.getElementById(id);
      const v = parseNum(el.value);
      if (!Number.isFinite(v) || v < 0) { flashInvalid(el); return; }
      vals[map[id]] = v;
    }
    Object.assign(state.rates, vals);
    state.rates.updatedAt = Date.now();
    save(); renderAll();
    document.getElementById('kur-durum').textContent = 'Elle güncellendi.';
  });

  // --- Yedekleme ---
  document.getElementById('btn-kopyala').addEventListener('click', async () => {
    const text = JSON.stringify(state, null, 0);
    try {
      await navigator.clipboard.writeText(text);
      document.getElementById('btn-kopyala').textContent = 'Kopyalandı ✓';
      setTimeout(() => { document.getElementById('btn-kopyala').textContent = 'Verileri Panoya Kopyala'; }, 1600);
    } catch (e) {
      alert('Kopyalanamadı. Tarayıcı izin vermiyor olabilir.');
    }
  });

  document.getElementById('btn-geri-yukle').addEventListener('click', () => {
    const ta = document.getElementById('restore-input');
    try {
      const parsed = JSON.parse(ta.value);
      if (!parsed || typeof parsed !== 'object') throw new Error('geçersiz');
      state = Object.assign(defaultState(), parsed);
      save(); renderAll();
      ta.value = '';
      document.getElementById('kur-durum').textContent = 'Yedek geri yüklendi.';
    } catch (e) {
      flashInvalid(ta);
    }
  });

  // Servis çalışıcısı (PWA / çevrimdışı). Native Android sarmalayıcısında (Capacitor,
  // origin "https://localhost") hiç kaydetmiyoruz: APK zaten tüm dosyaları paketinde
  // taşır, servis çalışıcısı sadece gerçek web/PWA sürümünde anlamlı. sw.js zaten bu
  // origin'de kendini kaldırıyor; burada baştan hiç çağırmayarak yeni kurulumlarda
  // gereksiz kayıt/önbellek oluşmasının önüne geçiyoruz.
  if ('serviceWorker' in navigator && location.hostname !== 'localhost') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  renderAll();

  // Uygulama her açıldığında kur 1 saatten eskiyse arka planda sessizce
  // tazelemeyi dener (internet yoksa sessizce başarısız olur, elle
  // girilen değerler öylece kalır). "Kurları Güncelle" düğmesi her zaman
  // elle de tetikleyebilir.
  const age = state.rates.updatedAt ? Date.now() - state.rates.updatedAt : Infinity;
  if (age > 60 * 60 * 1000) {
    updateRatesFromNetwork().catch(() => {});
  }
}

// Script </body> sonunda yüklendiği için DOM zaten hazır; doğrudan başlat.
init();
