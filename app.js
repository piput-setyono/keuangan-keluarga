/* Keuangan Keluarga — frontend (GitHub Pages / PWA) */
'use strict';

const S = { token: localStorage.getItem('kk_token') || '', user: null, akun: [], kategori: [], biaya: [],
  tx: [], pengguna: [], conf: {}, metode: [] };
const F = { jenis: 'Pengeluaran', editId: '', bukti: null, buktiLama: false, hapusBukti: false,
  biayaManual: false, sumber: 'Manual', antrian: [] };
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

// ---------------------------------------------------------------- util
const rp = (n) => (n < 0 ? '−' : '') + 'Rp' + Math.abs(Math.round(n || 0)).toLocaleString('id-ID');
const rpPendek = (n) => {
  const a = Math.abs(n), s = n < 0 ? '−' : '';
  if (a >= 1e9) return s + (a / 1e9).toFixed(1).replace('.', ',') + ' M';
  if (a >= 1e6) return s + (a / 1e6).toFixed(1).replace('.', ',') + ' jt';
  if (a >= 1e3) return s + Math.round(a / 1e3) + ' rb';
  return s + a;
};
const angka = (v) => Number(String(v || '').replace(/[^\d]/g, '')) || 0;
const pad = (n) => String(n).padStart(2, '0');
const hariIni = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const bulanIni = () => hariIni().slice(0, 7);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NAMA_BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const labelBulan = (ym) => NAMA_BLN[+ym.slice(5, 7) - 1] + ' ' + ym.slice(0, 4);
const tglIndo = (s) => { const d = new Date(s + 'T00:00:00'); return d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); };
const geserBulan = (ym, k) => { const d = new Date(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + k, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
const masker = (no) => { const d = String(no || '').replace(/\D/g, ''); return d ? '••' + d.slice(-4) : ''; };
const aktif = (arr) => arr.filter((x) => x.Aktif !== false);

function toast(msg, err) {
  const t = $('#toast'); t.textContent = msg; t.className = 'toast' + (err ? ' err' : ''); t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), err ? 5000 : 2600);
}
function loading(on) { $('#loading').hidden = !on; }

async function api(action, payload = {}, opt = {}) {
  if (!opt.silent) loading(true);
  try { return await Store.call(action, payload); }
  catch (e) {
    if (e.message === 'AUTH') { layarLogin('reauth'); throw new Error('Sesi Google berakhir. Ketuk "Lanjutkan" untuk masuk lagi.'); }
    throw e;
  } finally { if (!opt.silent) loading(false); }
}

// ---------------------------------------------------------------- saldo & laporan (murni, bisa diuji)
function efek(t) {
  const n = +t.Nominal || 0, b = +t.Biaya || 0;
  if (t.Jenis === 'Pemasukan') return [[t.Akun, n - b]];
  if (t.Jenis === 'Pengeluaran') return [[t.Akun, -(n + b)]];
  if (t.Jenis === 'Transfer') return [[t.Akun, -(n + b)], [t.AkunTujuan, n]];
  return [];
}
function hitungSaldo(akun, tx, sampai) {
  const m = {}, mulai = {};
  akun.forEach((a) => { m[a.Nama] = +a.SaldoAwal || 0; mulai[a.Nama] = a.TglSaldoAwal || '0000-00-00'; });
  tx.forEach((t) => {
    if (sampai && t.Tanggal > sampai) return;
    efek(t).forEach(([ak, d]) => { if (ak in m && t.Tanggal >= mulai[ak]) m[ak] += d; });
  });
  return m;
}
function isBiayaBank(t) { return t.Jenis === 'Pengeluaran' && t.Kategori === (S.conf.katBiayaBank || 'Biaya Bank & Admin'); }
function isPenyesuaian(t) { return String(t.Kategori || '').startsWith(S.conf.katPenyesuaian || 'Penyesuaian Saldo'); }
const isTT = (t) => t.Jenis === 'Pengeluaran' && (t.TakTerduga === true || t.TakTerduga === 'TRUE');
/** Ringkasan bulan. Penyesuaian saldo dipisah (tidak dihitung masuk/keluar). */
function ringkasBulan(tx, ym) {
  const r = { masuk: 0, keluar: 0, biaya: 0, biayaBank: 0, takTerduga: 0, dariSimpanan: 0, penyesuaian: 0, n: 0 };
  tx.forEach((t) => {
    if (!t.Tanggal.startsWith(ym)) return;
    r.n++; r.biaya += +t.Biaya || 0;
    if (isPenyesuaian(t)) { r.penyesuaian += t.Jenis === 'Pemasukan' ? +t.Nominal : -t.Nominal; return; }
    if (t.Jenis === 'Pemasukan') r.masuk += +t.Nominal;
    else if (t.Jenis === 'Pengeluaran') {
      if (isBiayaBank(t)) r.biayaBank += +t.Nominal; else r.keluar += +t.Nominal;
      if (isTT(t)) r.takTerduga += +t.Nominal;
      else if (dariSimpanan(t) && !isBiayaBank(t)) r.dariSimpanan += +t.Nominal;
    }
  });
  r.rutin = r.keluar - r.takTerduga - r.dariSimpanan;
  r.totalBiaya = r.biaya + r.biayaBank;
  r.selisih = r.masuk - r.keluar - r.totalBiaya;
  return r;
}
/** Nilai belanja rutin satu transaksi: pengeluaran bukan tak terduga & bukan penyesuaian, plus semua biaya admin. */
const dariSimpanan = (t) => t.Jenis === 'Pengeluaran' && !isPenyesuaian(t) && posAkun(t.Akun) !== 'Harian';
function nilaiRutin(t) {
  if (isPenyesuaian(t) || dariSimpanan(t)) return 0;
  let v = +t.Biaya || 0;
  if (t.Jenis === 'Pengeluaran' && !isTT(t)) v += +t.Nominal;
  return v;
}
const jmlHariBln = (ym) => new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate();
/** Total belanja rutin bulan ym dari tgl 1 s.d. hari ke-n (dibatasi jumlah hari bulan itu). Opsional per kategori. */
function rutinSampai(tx, ym, n, kat) {
  const batas = ym + '-' + pad(Math.min(n, jmlHariBln(ym)));
  return tx.reduce((s, t) => (t.Tanggal.startsWith(ym) && t.Tanggal <= batas && (!kat || t.Kategori === kat) ? s + nilaiRutin(t) : s), 0);
}
/** Penilaian boros/hemat: bandingkan s.d. hari yang sama dengan bulan lalu & rata-rata 3 bulan sebelumnya yang ada datanya. */
function penilaianBulan(tx, ym) {
  const n = ym === bulanIni() ? new Date().getDate() : jmlHariBln(ym);
  const cur = rutinSampai(tx, ym, n);
  const bulanData = new Set(tx.map((t) => t.Tanggal.slice(0, 7)));
  const prevs = [1, 2, 3].map((k) => geserBulan(ym, -k)).filter((b) => bulanData.has(b));
  const nilaiPrev = prevs.map((b) => rutinSampai(tx, b, n));
  const base = nilaiPrev.length ? nilaiPrev.reduce((a, b) => a + b, 0) / nilaiPrev.length : 0;
  const lalu = bulanData.has(geserBulan(ym, -1)) ? rutinSampai(tx, geserBulan(ym, -1), n) : null;
  const pct = base ? (cur - base) / base : null;
  const status = pct === null ? 'data' : pct > 0.1 ? 'boros' : pct < -0.1 ? 'hemat' : 'normal';
  // kategori yang naik tajam
  const kats = [...new Set(tx.filter((t) => t.Tanggal.startsWith(ym) && nilaiRutin(t) && t.Jenis === 'Pengeluaran').map((t) => t.Kategori))];
  const naik = prevs.length ? kats.map((k) => {
    const c = rutinSampai(tx, ym, n, k), b = prevs.reduce((s, p) => s + rutinSampai(tx, p, n, k), 0) / prevs.length;
    return { k, c, b, d: c - b, p: b ? (c - b) / b : null };
  }).filter((x) => x.d >= 50000 && (x.p === null || x.p >= 0.25)).sort((a, b) => b.d - a.d).slice(0, 3) : [];
  return { n, cur, base, lalu, pct, status, nBase: prevs.length, naik };
}
const posAkun = (nama) => ((S.akun.find((a) => a.Nama === nama) || {}).Pos || 'Harian');
/** Ditabung bersih: transfer dari pos Harian ke pos lain dikurangi pengambilan kembali. */
function ditabung(tx, ym) {
  const r = { masuk: 0, ambil: 0 };
  tx.forEach((t) => {
    if (t.Jenis !== 'Transfer' || !t.Tanggal.startsWith(ym)) return;
    const a = posAkun(t.Akun), b = posAkun(t.AkunTujuan);
    if (a === 'Harian' && b !== 'Harian') r.masuk += +t.Nominal;
    if (a !== 'Harian' && b === 'Harian') r.ambil += +t.Nominal;
  });
  r.bersih = r.masuk - r.ambil;
  return r;
}
const POS_DEFAULT = ['Harian', 'Dana Kegiatan', 'Tabungan', 'Dana Darurat', 'Investasi', 'Lainnya'];
const daftarPos = () => S.conf.pos || POS_DEFAULT;
function infoTarget(a, saldo) {
  const t = +a.Target || 0; if (!t) return null;
  const pct = Math.max(0, Math.min(1, saldo / t)), kurang = Math.max(0, t - saldo);
  let saran = '';
  if (kurang && a.TglTarget) {
    const hari = Math.round((new Date(a.TglTarget) - new Date(hariIni())) / 864e5);
    saran = hari > 0 ? `perlu ±${rp(Math.ceil(kurang / Math.max(1, hari / 7) / 1000) * 1000)}/minggu s.d. ${tglIndo(a.TglTarget)}` : 'tanggal target sudah lewat';
  }
  return { t, pct, kurang, saran };
}
function statSisihkan(nama, ym) {
  const l = S.tx.filter((t) => t.Jenis === 'Transfer' && t.AkunTujuan === nama && t.Tanggal.startsWith(ym));
  return { n: l.length, v: l.reduce((s, t) => s + +t.Nominal, 0) };
}
function kartuAkun(a, saldo) {
  const c = statusCocok(a), v = saldo[a.Nama], simpan = (a.Pos || 'Harian') !== 'Harian';
  const tg = infoTarget(a, v), st = simpan ? statSisihkan(a.Nama, bulanIni()) : null;
  return `<div class="saldo-card ${simpan ? 'simpan' : ''}">
    <div class="nm">${a.Jenis === 'Tunai' ? '💵' : a.Jenis === 'E-Wallet' ? '📱' : '🏦'} ${esc(a.Nama)} ${a.NoRekening ? '<span class="muted">' + masker(a.NoRekening) + '</span>' : ''}</div>
    <div class="vl ${v < 0 ? 'neg' : ''}">${rp(v)}</div>
    ${tg ? `<div class="tg"><div class="track"><div class="fill" style="width:${(tg.pct * 100).toFixed(1)}%"></div></div>
      <div class="small">${(tg.pct * 100).toFixed(0)}% dari ${rp(tg.t)}${tg.kurang ? ' · kurang ' + rp(tg.kurang) : ' · ✓ tercapai'}</div>${tg.saran ? `<div class="small muted">${tg.saran}</div>` : ''}</div>` : ''}
    ${st && st.n ? `<div class="small muted">Disisihkan bulan ini: ${st.n}× · ${rp(st.v)}</div>` : ''}
    <div class="ck ${c.ok ? 'ok' : 'no'}">${c.ok ? '✓' : '⚠'} ${c.teks}</div>
    <div class="card-act">${simpan ? `<button class="btn small primary" data-sisih="${esc(a.Nama)}">+ Sisihkan</button>` : ''}<button class="btn small" data-cocok="${esc(a.Nama)}">Cocokkan</button></div>
  </div>`;
}
function statusCocok(a) {
  if (!a.TglCocok) return { ok: false, teks: 'belum pernah dicocokkan' };
  const hari = Math.round((new Date(hariIni()) - new Date(a.TglCocok)) / 864e5);
  return { ok: hari <= 30, teks: hari === 0 ? 'dicocokkan hari ini' : `dicocokkan ${hari} hari lalu`, hari };
}
/** Siapa paling boros: belanja rutin per pencatat s.d. hari yang sama, dibanding kebiasaan orang itu sendiri (rata-rata 3 bulan). */
function penilaianOrang(tx, ym) {
  const n = ym === bulanIni() ? new Date().getDate() : jmlHariBln(ym);
  const batas = (b) => b + '-' + pad(Math.min(n, jmlHariBln(b)));
  const bulanData = new Set(tx.map((t) => t.Tanggal.slice(0, 7)));
  const prevs = [1, 2, 3].map((k) => geserBulan(ym, -k)).filter((b) => bulanData.has(b));
  const jumlah = (b, org) => tx.reduce((s, t) => (t.Pencatat === org && t.Tanggal.startsWith(b) && t.Tanggal <= batas(b) ? s + nilaiRutin(t) : s), 0);
  const orang = [...new Set(tx.filter((t) => t.Tanggal.startsWith(ym) || prevs.some((b) => t.Tanggal.startsWith(b))).map((t) => t.Pencatat).filter(Boolean))];
  const total = orang.reduce((s, o) => s + jumlah(ym, o), 0);
  const rows = orang.map((o) => {
    const cur = jumlah(ym, o), base = prevs.length ? prevs.reduce((s, b) => s + jumlah(b, o), 0) / prevs.length : 0;
    const pct = base >= 50000 ? (cur - base) / base : null;           // butuh kebiasaan minimal Rp50rb agar % bermakna
    return { o, cur, base, pct, porsi: total ? cur / total : 0, status: pct === null ? 'data' : pct > 0.1 ? 'boros' : pct < -0.1 ? 'hemat' : 'normal' };
  }).filter((r) => r.cur || r.base).sort((a, b) => (b.pct ?? -9) - (a.pct ?? -9) || b.cur - a.cur);
  const juara = rows.find((r) => r.status === 'boros') || null;
  const hemat = [...rows].reverse().find((r) => r.status === 'hemat') || null;
  return { n, rows, juara, hemat, nBase: prevs.length };
}
function htmlOrang(p) {
  if (!p.rows.length) return '<div class="empty">Belum ada pengeluaran bulan ini.</div>';
  const kepala = p.juara ? `<div class="nilai boros"><span class="st"><b>🏆 ${esc(p.juara.o)}</b> paling boros bulan ini</span> <span class="muted small">(+${(p.juara.pct * 100).toFixed(0)}% dari kebiasaannya)</span></div>`
    : `<div class="nilai normal"><span class="st"><b>🙌 Belum ada yang lebih boros</b></span> <span class="muted small">dari kebiasaannya masing-masing</span></div>`;
  const pujian = p.hemat ? `<div class="small" style="margin:4px 0 8px">🌟 Paling hemat: <b>${esc(p.hemat.o)}</b> (${(p.hemat.pct * 100).toFixed(0)}%)</div>` : '';
  const baris = p.rows.map((r) => { const [ic, lb] = LABEL_STATUS[r.status];
    return `<tr><td>${esc(r.o)}</td><td>${rp(r.cur)}<br><span class="muted">${(r.porsi * 100).toFixed(0)}% keluarga</span></td><td>${r.base ? rp(r.base) : '–'}</td><td class="st-${r.status}">${ic} ${r.pct === null ? lb : (r.pct > 0 ? '+' : '') + (r.pct * 100).toFixed(0) + '%'}</td></tr>`; }).join('');
  return kepala + pujian + `<table class="tbl"><tr><th>Anggota</th><th>S.d. tgl ${p.n}</th><th>Biasanya</th><th>Status</th></tr>${baris}</table>
    <p class="muted small" style="margin-top:6px">Dihitung dari <b>siapa yang mencatat</b>, hanya belanja rutin (tanpa tak terduga, dari simpanan, & penyesuaian). Bila satu orang mencatat belanja seluruh keluarga, angkanya ikut besar. Lihat persentasenya, bukan nominalnya.</p>`;
}
const LABEL_STATUS = { boros: ['▲', 'Lebih boros'], hemat: ['▼', 'Lebih hemat'], normal: ['●', 'Normal'], data: ['○', 'Belum cukup data'] };
function htmlPenilaian(p, ringkas) {
  const [ic, lb] = LABEL_STATUS[p.status];
  const pctTxt = p.pct === null ? '' : `${p.pct > 0 ? '+' : ''}${(p.pct * 100).toFixed(0)}%`;
  const dasar = p.nBase ? `rata-rata ${p.nBase} bulan sebelumnya s.d. tgl ${p.n}: ${rp(p.base)}` : 'butuh minimal 1 bulan data sebelumnya';
  return `<div class="nilai ${p.status}"><div class="between"><span class="st"><b>${ic} ${lb}</b> ${pctTxt}</span><span class="muted small">belanja rutin s.d. tgl ${p.n}</span></div>
    <div class="vl">${rp(p.cur)}</div><div class="muted small">${dasar}${p.lalu !== null ? ' · bulan lalu: ' + rp(p.lalu) : ''}</div>
    ${!ringkas && p.naik.length ? '<div class="small" style="margin-top:6px"><b>Naik tajam:</b> ' + p.naik.map((x) => `${esc(x.k)} ${x.p === null ? 'baru' : '+' + (x.p * 100).toFixed(0) + '%'} (${rp(x.c)})`).join(' · ') + '</div>' : ''}</div>`;
}
function kelompok(list, keyFn, valFn) {
  const m = new Map();
  list.forEach((x) => { const k = keyFn(x); if (k === null) return; m.set(k, (m.get(k) || 0) + valFn(x)); });
  return [...m.entries()].map(([k, v]) => ({ k, v })).filter((x) => x.v).sort((a, b) => b.v - a.v);
}

// ---------------------------------------------------------------- login Google
// ---------------------------------------------------------------- login & pilih buku keluarga
const URLP = new URLSearchParams(location.search);
function layarLogin(mode, pesan) {
  $('#nav').hidden = true; $('#btnSync').hidden = true; tampil('login');
  ['masuk', 'mulai', 'reauth', 'undangan', 'bukan'].forEach((m) => ($('#lg-' + m).hidden = m !== mode));
  $('#lgPesan').textContent = pesan || '';
  const me = Store.me;
  $$('.lgEmail').forEach((e) => (e.textContent = me ? me.email : ''));
}
async function aksiLogin(fn) {
  $('#lgPesan').textContent = '';
  loading(true);
  try { await fn(); } catch (e) { $('#lgPesan').textContent = e.message === 'AUTH' ? 'Sesi berakhir, masuk lagi.' : e.message; }
  finally { loading(false); }
}
async function masukBuku() {
  if (URLP.get('buku')) {
    const cur = Store.buku.id || ((JSON.parse(localStorage.getItem('kk_buku_' + Store.me.email) || 'null') || {}).id);
    if (cur !== URLP.get('buku')) return layarLogin('undangan');
  }
  if (await Store.cariBuku()) return bukaBuku();
  layarLogin('mulai');
}
async function bukaBuku() {
  try { await muat(); if (URLP.get('buku')) history.replaceState(null, '', location.pathname); }
  catch (e) {
    if (e.message === 'BUKAN_ANGGOTA') { Store.lupakanBuku(); return layarLogin('bukan'); }
    if (e.message === 'BUKU_TIDAK_BISA_DIBUKA') return layarLogin('mulai', 'Buku sebelumnya tidak bisa dibuka (dihapus atau akses dicabut). Pilih atau buat buku lagi.');
    if (/Sesi Google/.test(e.message)) return;
    layarLogin('mulai', e.message);
  }
}
function keluarLokal() { Store.logout(); S.user = null; layarLogin('masuk'); }
/** Google memblokir login OAuth di browser bawaan aplikasi (WebView) seperti WA/IG/FB/TikTok (error 403 disallowed_useragent). */
function cekInApp() {
  const ua = navigator.userAgent || '';
  const android = /Android/i.test(ua), ios = /iPhone|iPad|iPod/i.test(ua);
  const app = /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Line\/|TikTok|musical_ly|Bytedance|Snapchat|Twitter|MicroMessenger/i.test(ua);
  const webviewAndroid = android && /; wv\)/.test(ua);
  const webviewIOS = ios && !/Safari\//.test(ua) && !navigator.standalone;
  if (!(app || webviewAndroid || webviewIOS)) return;
  $('#inapp').hidden = false;
  const url = location.href.split('#')[0];
  if (android) {
    const b = $('#btnChrome'); b.hidden = false;
    b.href = 'intent://' + url.replace(/^https?:\/\//, '') + '#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=' + encodeURIComponent(url) + ';end';
    $('#inappLangkah').innerHTML = 'Bila tombol di atas tidak berfungsi: ketuk menu <b>⋮</b> di pojok kanan atas › <b>Buka di Chrome</b> / <b>Buka di browser</b>.';
  } else {
    $('#inappLangkah').innerHTML = 'Ketuk ikon <b>⋯</b> atau <b>Bagikan</b> › <b>Buka di Safari</b> / <b>Buka di browser</b>. Atau salin link lalu tempel di Safari.';
  }
  $('#btnSalinLink').onclick = async () => {
    try { await navigator.clipboard.writeText(url); toast('Link disalin. Tempel di Chrome/Safari.'); }
    catch (e) { prompt('Salin link ini, lalu buka di Chrome/Safari:', url); }
  };
}
function pasangLogin() {
  $('#btnMasuk').onclick = () => aksiLogin(async () => { await Store.login('select_account'); await masukBuku(); });
  cekInApp();
  $('#btnLanjut').onclick = () => aksiLogin(async () => { await Store.login(''); await masukBuku(); });
  let lokasi = null;
  const judulBuku = () => { const n = $('#lgKeluarga').value.trim() || 'Keluarga …'; return /^keluarga\b/i.test(n) ? 'Keuangan ' + n : 'Keuangan Keluarga ' + n; };
  $('#lgKeluarga').addEventListener('input', () => lokasi && setLokasi(lokasi));
  const setLokasi = (l) => {
    lokasi = l;
    $('#lgLokasi').className = 'lokasi-pilih' + (l ? '' : ' kosong');
    $('#lgLokasi').innerHTML = l ? `📁 <b>${esc(l.nama)}</b><br><span class="muted small">Di dalamnya dibuat folder khusus <b>${esc(judulBuku())}</b> berisi spreadsheet & folder Bukti Transaksi. Hanya folder khusus ini yang dibagikan ke anggota.</span>` : '📁 Belum dipilih';
    $('#btnBuat').disabled = !l;
  };
  $('#btnPilihFolder').onclick = () => aksiLogin(async () => setLokasi(await Store.pilihFolder('')));
  $('#btnPakaiLink').onclick = () => aksiLogin(async () => {
    const id = Store.idDariLink($('#lgLinkFolder').value);
    if (!id) throw new Error('Link folder tidak dikenali. Salin dari Drive: buka folder › Bagikan › Salin link.');
    setLokasi(await Store.pilihFolder(id));
  });
  $('#btnFolderUtama').onclick = (e) => { e.preventDefault(); setLokasi({ id: 'root', nama: 'My Drive (folder utama)' }); };
  $('#btnBuat').onclick = () => aksiLogin(async () => {
    const nama = $('#lgKeluarga').value.trim();
    if (!nama) throw new Error('Isi nama keluarga, mis. "Keluarga Anonim".');
    if (!lokasi) throw new Error('Pilih dulu lokasi folder di Google Drive.');
    await Store.buatBuku(nama, lokasi); await bukaBuku();
    toast('Buku keuangan dibuat di folder ' + lokasi.nama + ' ✓');
  });
  const pilih = (ids) => aksiLogin(async () => { await Store.bukaDariPicker(ids); await bukaBuku(); });
  $('#btnUndangan').onclick = () => pilih([URLP.get('buku'), URLP.get('folder')].filter(Boolean).join(','));
  $('#btnPilihLama').onclick = () => pilih('');
  $('#btnPilihLama2').onclick = () => pilih('');
  $$('.btnGanti').forEach((b) => (b.onclick = () => aksiLogin(async () => { Store.logout(); await Store.login('select_account'); await masukBuku(); })));
}

async function muat(silent) {
  const d = await api('bootstrap', {}, { silent });
  Object.assign(S, { user: d.user, akun: d.akun, kategori: d.kategori, biaya: d.biaya, tx: d.transaksi,
    pengguna: d.pengguna, conf: d.pengaturan, metode: d.metode });
  S.tx.sort((a, b) => (b.Tanggal + b.DibuatPada).localeCompare(a.Tanggal + a.DibuatPada));
  $('#judul').textContent = S.conf.namaAplikasi;
  $('#nav').hidden = false; $('#btnSync').hidden = false;
  isiPilihan();
  if (!$$('.view').some((v) => !v.hidden && v.id !== 'v-login')) tampil('beranda'); else renderAktif();
}

// ---------------------------------------------------------------- navigasi
let viewAktif = 'login';
function tampil(v) {
  viewAktif = v;
  $$('.view').forEach((x) => (x.hidden = x.id !== 'v-' + v));
  $$('.bottomnav button').forEach((b) => b.classList.toggle('on', b.dataset.go === v));
  window.scrollTo(0, 0);
  renderAktif();
}
function renderAktif() {
  ({ beranda: renderBeranda, riwayat: renderRiwayat, laporan: renderLaporan, atur: renderAtur, catat: () => { } }[viewAktif] || (() => { }))();
}

// ---------------------------------------------------------------- beranda
function iconTx(t) { return t.Jenis === 'Pemasukan' ? '⬇️' : t.Jenis === 'Transfer' ? '🔁' : (t.Metode === 'QRIS' ? '🔳' : t.Metode === 'Tunai' ? '💵' : '⬆️'); }
function itemTx(t) {
  const judul = t.Jenis === 'Transfer' ? t.Akun + ' → ' + t.AkunTujuan : (t.Keterangan || t.Kategori || t.Jenis);
  const sub = [t.Jenis === 'Transfer' ? t.Keterangan : t.Kategori, t.Jenis !== 'Transfer' ? t.Akun : '', t.Metode, t.Pencatat]
    .filter(Boolean).join(' · ');
  const tanda = t.Jenis === 'Pemasukan' ? '+' : t.Jenis === 'Pengeluaran' ? '−' : '';
  return `<div class="item" data-id="${esc(t.ID)}"><div class="ic">${iconTx(t)}</div>
    <div class="mid"><div class="t1">${esc(judul)}</div><div class="t2">${isTT(t) ? '<span class="tag tt">⚡ tak terduga</span>' : ''}${isPenyesuaian(t) ? '<span class="tag">penyesuaian</span>' : ''}${esc(sub)}${t.BuktiURL ? ' · 📎' : ''}</div></div>
    <div class="amt">${tanda}${rp(t.Nominal)}${+t.Biaya ? `<span class="fee">biaya ${rp(t.Biaya)}</span>` : ''}</div></div>`;
}
function renderBeranda() {
  const saldo = hitungSaldo(S.akun, S.tx);
  const ak = aktif(S.akun).sort((a, b) => (+a.Urutan || 0) - (+b.Urutan || 0));
  $('#totalSaldo').textContent = rp(ak.reduce((s, a) => s + saldo[a.Nama], 0));
  const r = ringkasBulan(S.tx, bulanIni());
  $('#ringkasBulan').innerHTML = `<div>Masuk ${labelBulan(bulanIni())}<b>${rp(r.masuk)}</b></div>
    <div>Keluar<b>${rp(r.keluar)}</b></div><div>Biaya bank/admin<b>${rp(r.totalBiaya)}</b></div>`;
  const posList = daftarPos();
  const perPos = posList.map((p) => ({ p, v: ak.filter((a) => (a.Pos || 'Harian') === p).reduce((s, a) => s + saldo[a.Nama], 0), n: ak.filter((a) => (a.Pos || 'Harian') === p).length })).filter((x) => x.n);
  const tb = ditabung(S.tx, bulanIni());
  $('#posSaldo').innerHTML = perPos.map((x) => `<a class="pos-card" href="#grp-${esc(x.p).replace(/\s/g, '-')}"><div class="nm">${esc(x.p)} <span class="muted">${x.n} akun</span></div><div class="vl ${x.v < 0 ? 'neg' : ''}">${rp(x.v)}</div></a>`).join('') +
    `<div class="pos-note">Ditabung bersih bulan ini: <b>${rp(tb.bersih)}</b>${tb.ambil ? ` (masuk ${rp(tb.masuk)}, diambil ${rp(tb.ambil)})` : ''}</div>`;
  $('#berandaNilai').innerHTML = htmlPenilaian(penilaianBulan(S.tx, bulanIni()), true) + (r.takTerduga ? `<div class="small" style="margin-top:6px">⚡ Tak terduga bulan ini: <b>${rp(r.takTerduga)}</b> (tidak dihitung dalam penilaian)</div>` : '') +
    (() => { const po = penilaianOrang(S.tx, bulanIni()); return po.juara && po.rows.length > 1 ? `<div class="small" style="margin-top:4px">🏆 Paling boros: <b>${esc(po.juara.o)}</b> (+${(po.juara.pct * 100).toFixed(0)}% dari kebiasaannya)</div>` : ''; })() +
    (r.dariSimpanan ? `<div class="small" style="margin-top:4px">🎁 Dibiayai dari simpanan: <b>${rp(r.dariSimpanan)}</b> (tidak dihitung dalam penilaian)</div>` : '');
  $('#listSaldo').innerHTML = perPos.map((x) => `<div class="grp" id="grp-${esc(x.p).replace(/\s/g, '-')}"><div class="grp-h"><span>${esc(x.p)}</span><b>${rp(x.v)}</b></div>
    <div class="saldo-grid">${ak.filter((a) => (a.Pos || 'Harian') === x.p).map((a) => kartuAkun(a, saldo)).join('')}</div></div>`).join('') || '<div class="empty">Belum ada akun. Tambahkan di menu Atur.</div>';
  $('#berandaAnggaran').innerHTML = htmlAnggaran(bulanIni(), 4) || '<div class="empty">Belum ada anggaran. Isi di menu Atur › Kategori.</div>';
  $('#berandaTx').innerHTML = S.tx.slice(0, 6).map(itemTx).join('') || '<div class="empty">Belum ada transaksi.</div>';
}

function htmlAnggaran(ym, batas) {
  const pakai = kelompok(S.tx.filter((t) => t.Jenis === 'Pengeluaran' && t.Tanggal.startsWith(ym)), (t) => t.Kategori, (t) => +t.Nominal);
  const m = Object.fromEntries(pakai.map((x) => [x.k, x.v]));
  const today = new Date(); const ymNow = bulanIni();
  const hariKe = ym === ymNow ? today.getDate() : 31;
  const jmlHari = new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate();
  let rows = aktif(S.kategori).filter((k) => k.Tipe === 'Pengeluaran' && +k.Anggaran > 0)
    .map((k) => ({ k, real: m[k.Nama] || 0, pct: (m[k.Nama] || 0) / +k.Anggaran }))
    .sort((a, b) => b.pct - a.pct);
  if (batas) rows = rows.slice(0, batas);
  return rows.map(({ k, real, pct }) => {
    const proy = ym === ymNow && hariKe > 0 ? real / Math.min(hariKe, jmlHari) * jmlHari : real;
    const cls = pct > 1 ? 'over' : (pct > 0.8 || proy > +k.Anggaran) ? 'warn' : '';
    const st = pct > 1 ? `⚠ Lewat ${rp(real - k.Anggaran)}` : cls === 'warn' ? `▲ Diperkirakan habis/lewat (proyeksi ${rp(proy)})` : `Sisa ${rp(k.Anggaran - real)}`;
    return `<div class="bud ${cls}"><div class="top"><span>${esc(k.Nama)}</span><span>${rp(real)} / ${rp(k.Anggaran)}</span></div>
      <div class="track"><div class="fill" style="width:${Math.min(100, pct * 100).toFixed(1)}%"></div></div><div class="st">${st}</div></div>`;
  }).join('');
}

// ---------------------------------------------------------------- pilihan (select)
function opsi(list, val, kosong) {
  return (kosong !== undefined ? `<option value="">${esc(kosong)}</option>` : '') +
    list.map((x) => `<option ${x === val ? 'selected' : ''}>${esc(x)}</option>`).join('');
}
function isiPilihan() {
  const ak = aktif(S.akun).map((a) => a.Nama);
  $('#fAkun').innerHTML = opsi(ak, $('#fAkun').value, '— pilih akun —');
  $('#fTujuan').innerHTML = opsi(ak, $('#fTujuan').value, '— pilih akun tujuan —');
  $('#fMetode').innerHTML = opsi(S.metode, $('#fMetode').value || 'Tunai');
  $('#fLayanan').innerHTML = opsi(aktif(S.biaya).map((b) => b.Layanan), $('#fLayanan').value, '— tanpa biaya —');
  $('#rAkun').innerHTML = opsi(S.akun.map((a) => a.Nama), $('#rAkun').value, 'Semua akun');
  isiKategori();
}
function isiKategori(val) {
  const tipe = F.jenis === 'Pemasukan' ? 'Pemasukan' : 'Pengeluaran';
  const v = val !== undefined ? val : $('#fKategori').value;
  $('#fKategori').innerHTML = opsi(aktif(S.kategori).filter((k) => k.Tipe === tipe).map((k) => k.Nama), v, '— pilih kategori —');
}

// ---------------------------------------------------------------- formulir catat
function setJenis(j) {
  F.jenis = j;
  $$('#segJenis button').forEach((b) => b.classList.toggle('on', b.dataset.j === j));
  $('#wrapTujuan').hidden = j !== 'Transfer';
  $('#wrapKategori').hidden = j === 'Transfer';
  $('#wrapTT').hidden = j !== 'Pengeluaran';
  infoTransfer();
  $('#lblAkun').textContent = j === 'Pemasukan' ? 'Masuk ke akun' : 'Dari akun';
  if (j === 'Transfer' && $('#fMetode').value === 'Tunai') $('#fMetode').value = 'Transfer';
  isiKategori();
  saranBiaya(); dampak();
}
function akunObj(n) { return S.akun.find((a) => a.Nama === n); }
function saranBiaya() {
  if (F.biayaManual) return;
  const metode = $('#fMetode').value;
  const asal = akunObj($('#fAkun').value), tuj = akunObj($('#fTujuan').value);
  const cand = aktif(S.biaya).filter((b) => b.Metode === metode);
  let pilih = null;
  if (metode === 'Transfer') {
    let rel = 'Antar bank';
    if (F.jenis === 'Transfer' && asal && tuj && asal.Bank && tuj.Bank && asal.Bank.trim().toLowerCase() === tuj.Bank.trim().toLowerCase()) rel = 'Sesama bank';
    if (F.jenis === 'Transfer' && tuj && tuj.Jenis === 'Tunai') rel = '';
    pilih = cand.find((b) => b.Otomatis === rel) || null;
  } else pilih = cand.find((b) => b.Otomatis === 'Selalu') || null;
  $('#fLayanan').value = pilih ? pilih.Layanan : '';
  $('#fBiaya').value = pilih && +pilih.Nominal ? (+pilih.Nominal).toLocaleString('id-ID') : '';
}
function dampak() {
  const n = angka($('#fNominal').value), b = angka($('#fBiaya').value), a = $('#fAkun').value;
  if (!n || !a) { $('#dampak').textContent = ''; return; }
  const saldo = hitungSaldo(S.akun, S.tx.filter((t) => t.ID !== F.editId))[a] || 0;
  let txt;
  if (F.jenis === 'Pemasukan') txt = `Saldo ${a} bertambah ${rp(n - b)} → ${rp(saldo + n - b)}`;
  else txt = `Saldo ${a} berkurang ${rp(n + b)}${b ? ' (termasuk biaya ' + rp(b) + ')' : ''} → ${rp(saldo - n - b)}`;
  if (F.jenis === 'Transfer' && $('#fTujuan').value) txt += ` · ${$('#fTujuan').value} +${rp(n)}`;
  $('#dampak').textContent = txt;
}
function infoTransfer() {
  const el = $('#infoTabung'); if (!el) return;
  if (F.jenis !== 'Transfer' || !$('#fAkun').value || !$('#fTujuan').value) { el.hidden = true; return; }
  const a = posAkun($('#fAkun').value), b = posAkun($('#fTujuan').value);
  el.hidden = a === b;
  el.textContent = a === 'Harian' ? `💰 Dihitung sebagai menabung (${a} → ${b})` : b === 'Harian' ? `↩ Dihitung sebagai mengambil dari ${a}` : `🔁 Pindah antar pos simpanan (${a} → ${b})`;
}
function resetForm() {
  F.editId = ''; F.bukti = null; F.buktiLama = false; F.hapusBukti = false; F.biayaManual = false; F.sumber = 'Manual';
  $('#fTx').reset(); $('#fTanggal').value = hariIni(); $('#fMetode').value = 'Tunai';
  $('#editInfo').hidden = true; $('#btnHapusTx').hidden = true; $('#aiCatatan').hidden = true;
  $('#buktiWrap').hidden = true; $('#aiTeks').value = '';
  setJenis('Pengeluaran');
}
function isiForm(t, catatan) {
  setJenis(t.Jenis || 'Pengeluaran');
  $('#fTanggal').value = t.Tanggal || hariIni();
  $('#fNominal').value = +t.Nominal ? (+t.Nominal).toLocaleString('id-ID') : '';
  if (t.Metode) $('#fMetode').value = t.Metode;
  $('#fAkun').value = t.Akun || '';
  $('#fTujuan').value = t.AkunTujuan || '';
  isiKategori(t.Kategori || '');
  $('#fKet').value = t.Keterangan || '';
  $('#fTT').checked = isTT(t) || t.TakTerduga === true;
  infoTransfer();
  if (t.Biaya === null || t.Biaya === undefined) { F.biayaManual = false; saranBiaya(); }
  else { F.biayaManual = true; $('#fLayanan').value = t.LayananBiaya || ''; $('#fBiaya').value = +t.Biaya ? (+t.Biaya).toLocaleString('id-ID') : ''; }
  $('#aiCatatan').hidden = !catatan; $('#aiCatatan').textContent = catatan ? '🤖 ' + catatan : '';
  dampak();
}
function editTx(id) {
  const t = S.tx.find((x) => x.ID === id); if (!t) return;
  tampil('catat'); resetForm();
  F.editId = id; F.buktiLama = !!t.BuktiURL;
  isiForm(t);
  $('#editInfo').hidden = false; $('#editInfo').textContent = `✏️ Mengubah transaksi (dicatat ${t.Pencatat}, sumber ${t.Sumber})`;
  $('#btnHapusTx').hidden = false;
  if (t.BuktiURL) { $('#buktiWrap').hidden = false; $('#buktiImg').src = 'icon-192.png'; $('#buktiImg').alt = 'Lihat bukti'; $('#buktiImg').onclick = () => lihatBukti(id); }
}
function lihatBukti(id) { const t = S.tx.find((x) => x.ID === id); if (t && t.BuktiURL) window.open(t.BuktiURL, '_blank', 'noopener'); }
function ambilForm() {
  return { ID: F.editId || undefined, Jenis: F.jenis, Tanggal: $('#fTanggal').value, Nominal: angka($('#fNominal').value),
    Akun: $('#fAkun').value, AkunTujuan: $('#fTujuan').value, Kategori: $('#fKategori').value, Metode: $('#fMetode').value,
    LayananBiaya: $('#fLayanan').value, Biaya: angka($('#fBiaya').value), Keterangan: $('#fKet').value.trim(), Sumber: F.sumber,
    TakTerduga: F.jenis === 'Pengeluaran' && $('#fTT').checked };
}
async function simpanForm(ev) {
  ev.preventDefault();
  const t = ambilForm();
  if (!t.Nominal) return toast('Nominal belum diisi.', true);
  if (!t.Akun) return toast('Pilih akun.', true);
  if (t.Jenis === 'Transfer' && !t.AkunTujuan) return toast('Pilih akun tujuan.', true);
  if (t.Jenis !== 'Transfer' && !t.Kategori) return toast('Pilih kategori.', true);
  try {
    const row = await api('simpanTransaksi', { tx: t, bukti: F.bukti, hapusBukti: F.hapusBukti });
    S.tx = S.tx.filter((x) => x.ID !== row.ID); S.tx.unshift(row);
    S.tx.sort((a, b) => (b.Tanggal + b.DibuatPada).localeCompare(a.Tanggal + a.DibuatPada));
    toast(F.editId ? 'Perubahan disimpan ✓' : 'Transaksi disimpan ✓');
    const edit = !!F.editId;
    resetForm();
    if (F.antrian.length) muatAntrian();
    else if (edit) tampil('riwayat');
  } catch (e) { toast(e.message, true); }
}
async function hapusTx() {
  if (!F.editId || !confirm('Hapus transaksi ini? (data ditandai terhapus di spreadsheet)')) return;
  try {
    await api('hapusTransaksi', { id: F.editId });
    S.tx = S.tx.filter((x) => x.ID !== F.editId); resetForm(); toast('Transaksi dihapus'); tampil('riwayat');
  } catch (e) { toast(e.message, true); }
}

// ---------------------------------------------------------------- foto & suara & AI
function kompres(file, maks = 1600, q = 0.82) {
  return new Promise((ok, gagal) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, maks / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      const data = c.toDataURL('image/jpeg', q);
      ok({ base64: data.split(',')[1], mime: 'image/jpeg', preview: data });
    };
    img.onerror = () => gagal(new Error('Gambar tidak bisa dibaca.'));
    img.src = url;
  });
}
function bacaFile(file) {
  return new Promise((ok, gagal) => {
    const r = new FileReader();
    r.onload = () => ok({ base64: String(r.result).split(',')[1], mime: file.type || 'application/pdf', nama: file.name });
    r.onerror = () => gagal(new Error('File tidak bisa dibaca.'));
    r.readAsDataURL(file);
  });
}
function pasangBukti(b) {
  F.bukti = { base64: b.base64, mime: b.mime }; F.hapusBukti = false;
  $('#buktiWrap').hidden = false; $('#buktiImg').src = b.preview; $('#buktiImg').onclick = null;
}
async function prosesAI(extra = {}) {
  if (!S.conf.aiAktif) return toast('Fitur AI belum aktif: kepala keluarga perlu mengisi kunci Gemini di menu Atur (lihat Bantuan).', true);
  const teks = $('#aiTeks').value.trim();
  if (!teks && !extra.gambar) return toast('Ucapkan/ketik sesuatu atau ambil foto dulu.', true);
  $('#aiStatus').textContent = '⏳ AI membaca…';
  try {
    const hasil = await api('prosesAI', { teks, gambar: extra.gambar, jenisHint: F.jenis }, { silent: true });
    $('#aiStatus').textContent = '';
    if (!hasil.length) return toast('AI tidak menemukan transaksi.', true);
    F.sumber = extra.gambar ? 'Foto' : (extra.suara ? 'Suara' : 'Teks AI');
    const buktiSimpan = F.bukti;
    F.antrian = hasil.slice(1).map((h) => ({ ...h, _sumber: F.sumber, _bukti: buktiSimpan }));
    const editId = F.editId;
    isiForm(hasil[0], hasil[0].Catatan || (hasil[0].Akun ? '' : 'Akun belum dikenali, silakan pilih.'));
    F.editId = editId;
    renderAntrian();
    toast('Formulir terisi. Periksa lalu Simpan.');
  } catch (e) { $('#aiStatus').textContent = ''; toast(e.message, true); }
}
function renderAntrian() {
  const box = $('#aiAntrian');
  box.hidden = !F.antrian.length;
  box.innerHTML = F.antrian.length ? `<b>${F.antrian.length} transaksi lain menunggu</b> (muncul setelah Simpan):` +
    F.antrian.map((h) => `<div class="queue-item"><span>${esc(h.Keterangan || h.Kategori || h.Jenis)}</span><span>${rp(h.Nominal)}</span></div>`).join('') : '';
}
function muatAntrian() {
  const h = F.antrian.shift();
  F.sumber = h._sumber; if (h._bukti) pasangBukti({ ...h._bukti, preview: 'data:' + h._bukti.mime + ';base64,' + h._bukti.base64 });
  isiForm(h, h.Catatan); renderAntrian();
  toast('Transaksi berikutnya dari AI');
}

let rek = null;
function mulaiSuara() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { $('#aiTeks').focus(); return toast('Browser tidak mendukung suara langsung. Gunakan tombol mikrofon di keyboard HP.', true); }
  if (rek) { rek.stop(); return; }
  rek = new SR(); rek.lang = 'id-ID'; rek.interimResults = true; rek.continuous = false;
  const awal = $('#aiTeks').value ? $('#aiTeks').value + ' ' : '';
  let akhir = '';
  rek.onresult = (e) => {
    let s = ''; for (const r of e.results) s += r[0].transcript;
    akhir = s; $('#aiTeks').value = awal + s;
  };
  rek.onerror = (e) => { toast(e.error === 'not-allowed' ? 'Izin mikrofon ditolak.' : 'Suara tidak tertangkap, coba lagi.', true); };
  rek.onend = () => { $('#btnMic').classList.remove('rec'); $('#btnMic').innerHTML = '<span class="ico">🎤</span> Suara'; rek = null; if (akhir.trim()) prosesAI({ suara: true }); };
  rek.start();
  $('#btnMic').classList.add('rec'); $('#btnMic').innerHTML = '<span class="ico">⏺</span> Bicara… (tap stop)';
}

// ---------------------------------------------------------------- impor mutasi
let MUT = null;
function mulaiMutasi() {
  if (!S.conf.aiAktif) return toast('Fitur AI belum aktif: kepala keluarga perlu mengisi kunci Gemini di menu Atur (lihat Bantuan).', true);
  const bank = aktif(S.akun).filter((a) => a.Jenis !== 'Tunai');
  if (!bank.length) return toast('Tambahkan akun bank dulu di menu Atur.', true);
  modal(`<h3>Impor mutasi rekening</h3>
    <p class="muted small">Foto/screenshot mutasi atau PDF rekening koran. AI menandai <b>bunga, biaya admin, pajak</b> dan mendeteksi transaksi yang sudah tercatat.</p>
    <label>Mutasi dari akun<select id="mAkun">${opsi(bank.map((a) => a.Nama), bank[0].Nama)}</select></label>
    <div class="row2"><button class="btn" data-tutup>Batal</button><button class="btn primary" id="mPilih">Pilih file…</button></div>`);
  $('#mPilih').onclick = () => { MUT = { akun: $('#mAkun').value }; $('#inMutasi').click(); };
}
async function prosesFileMutasi(file) {
  if (!file || !MUT) return;
  try {
    let f;
    if (file.type === 'application/pdf') {
      if (file.size > 7.5 * 1024 * 1024) throw new Error('PDF terlalu besar (maks ±7 MB).');
      f = await bacaFile(file);
    } else f = await kompres(file, 2200, 0.85);
    modal('<h3>Membaca mutasi…</h3><p class="muted small">AI sedang membaca setiap baris. Bisa 10–40 detik untuk PDF panjang.</p><div class="spin" style="margin:16px auto"></div>');
    const r = await api('prosesMutasi', { akun: MUT.akun, file: { base64: f.base64, mime: f.mime } }, { silent: true });
    MUT = { ...r, file: { base64: f.base64, mime: f.mime } };
    renderMutasi();
  } catch (e) { tutupModal(); toast(e.message, true); }
}
function renderMutasi() {
  const r = MUT;
  let rekon = '';
  if (r.saldoAkhir !== null) {
    const tgl = r.tanggalSaldoAkhir || hariIni();
    const app = hitungSaldo(S.akun, S.tx, tgl)[r.akun] || 0;
    const tambah = r.baris.filter((b) => b._pilih).reduce((s, b) => {
      const e = efek(b).find(([a]) => a === r.akun); return s + (e ? e[1] : 0);
    }, 0);
    const beda = r.saldoAkhir - (app + tambah);
    rekon = `<div class="rekon ${beda === 0 ? 'ok' : 'beda'}">Saldo akhir di mutasi (${esc(tgl)}): <b>${rp(r.saldoAkhir)}</b><br>
      Saldo aplikasi setelah impor baris terpilih: ${rp(app + tambah)}<br>
      ${beda === 0 ? '<b>✓ Cocok</b>' : `<b>Selisih ${rp(beda)}</b> — mungkin ada transaksi yang belum tercatat/terpilih, atau saldo awal akun perlu disesuaikan.`}</div>`;
  }
  const n = r.baris.filter((b) => b._pilih).length;
  $('#modalBox').innerHTML = `<div class="mut-head"><h3>Mutasi ${esc(r.akun)}</h3>
    <div class="muted small">${esc(r.periode || '')} · ${r.baris.length} baris terbaca</div>${rekon}
    <div class="row2"><button class="btn small" id="mPenting">Pilih bunga/biaya/pajak</button><button class="btn small" id="mSemuaBaru">Pilih semua yang belum tercatat</button></div></div>
    <div id="mList">${r.baris.map((b, i) => `<div class="mut-row">
      <input type="checkbox" data-i="${i}" ${b._pilih ? 'checked' : ''} aria-label="Pilih baris ${i + 1}">
      <div class="mid"><div>${b._penting ? '<span class="tag pt">' + esc(b._tipe.replace('_', ' ')) + '</span>' : ''}${b._dobel ? '<span class="tag dup">sudah tercatat?</span>' : ''}${esc(b.Keterangan)}</div>
      <div class="d">${esc(b.Tanggal)} · ${esc(b.Jenis === 'Transfer' ? b.Akun + ' → ' + b.AkunTujuan : (b.Kategori || 'kategori?'))}${b._dobel ? ' · mirip: ' + esc(b._dobel) : ''}</div></div>
      <div class="amt" style="color:${b._arah === 'kredit' ? 'var(--good)' : 'inherit'}">${b._arah === 'kredit' ? '+' : '−'}${rp(b.Nominal)}</div></div>`).join('') || '<div class="empty">Tidak ada baris terbaca.</div>'}</div>
    <div class="mut-actions"><p class="muted small">Baris tanpa kategori akan masuk “Lain-lain”. Bisa diedit satu per satu di Riwayat setelah impor.</p>
    <div class="row2"><button class="btn" data-tutup>Batal</button><button class="btn primary" id="mImpor" ${n ? '' : 'disabled'}>Impor ${n} baris</button></div></div>`;
  $$('#mList input').forEach((c) => (c.onchange = () => { r.baris[+c.dataset.i]._pilih = c.checked; renderMutasi(); }));
  $('#mPenting').onclick = () => { r.baris.forEach((b) => (b._pilih = b._penting && !b._dobel)); renderMutasi(); };
  $('#mSemuaBaru').onclick = () => { r.baris.forEach((b) => (b._pilih = !b._dobel)); renderMutasi(); };
  $('#mImpor').onclick = imporMutasi;
}
async function imporMutasi() {
  const lain = (tipe) => (aktif(S.kategori).find((k) => k.Tipe === tipe && /^lain/i.test(k.Nama)) || {}).Nama || '';
  const rows = MUT.baris.filter((b) => b._pilih).map((b) => {
    const t = { Tanggal: b.Tanggal, Jenis: b.Jenis, Akun: b.Akun, AkunTujuan: b.AkunTujuan, Kategori: b.Kategori,
      Nominal: b.Nominal, Metode: b.Metode, LayananBiaya: '', Biaya: 0, Keterangan: b.Keterangan };
    if (t.Jenis !== 'Transfer' && !t.Kategori) t.Kategori = lain(t.Jenis);
    return t;
  });
  try {
    const hasil = await api('simpanBanyak', { rows, bukti: MUT.file, sumber: 'Mutasi' });
    S.tx.push(...hasil); S.tx.sort((a, b) => (b.Tanggal + b.DibuatPada).localeCompare(a.Tanggal + a.DibuatPada));
    tutupModal(); MUT = null; toast(hasil.length + ' transaksi dari mutasi diimpor ✓'); tampil('riwayat');
  } catch (e) { toast(e.message, true); }
}

// ---------------------------------------------------------------- sisihkan (transfer cepat ke celengan/simpanan)
function formSisih(nama) {
  const tuju = S.akun.find((x) => x.Nama === nama); if (!tuju) return;
  const harian = aktif(S.akun).filter((a) => (a.Pos || 'Harian') === 'Harian');
  if (!harian.length) return toast('Belum ada akun ber-Pos Harian sebagai sumber.', true);
  const def = (tuju.Jenis === 'Tunai' ? harian.find((a) => a.Jenis === 'Tunai') : harian.find((a) => a.Jenis !== 'Tunai')) || harian[0];
  const st = statSisihkan(nama, bulanIni());
  modal(`<h3>Sisihkan ke ${esc(nama)}</h3>
    <p class="muted small">Bulan ini sudah ${st.n}× (${rp(st.v)}). Tercatat sebagai Transfer, dihitung <b>ditabung</b>.</p>
    <label>Nominal (Rp)<input id="sNom" inputmode="numeric" class="big" placeholder="0"></label>
    <div class="chips">${[2000, 5000, 10000, 20000, 50000, 100000].map((v) => `<button type="button" class="chip" data-v="${v}">${rpPendek(v)}</button>`).join('')}</div>
    <label>Dari akun<select id="sDari">${opsi(harian.map((a) => a.Nama), def.Nama)}</select></label>
    <div class="row2"><label>Tanggal<input id="sTgl" type="date" value="${hariIni()}"></label>
    <label>Catatan<input id="sKet" placeholder="mis. uang receh"></label></div>
    <div class="row2"><button class="btn" data-tutup>Batal</button><button class="btn primary" id="sSimpan">Simpan</button></div>`);
  formatUang($('#sNom'));
  $$('.chip').forEach((c) => (c.onclick = () => { $('#sNom').value = (angka($('#sNom').value) + +c.dataset.v).toLocaleString('id-ID'); }));
  $('#sSimpan').onclick = async () => {
    const n = angka($('#sNom').value); if (!n) return toast('Isi nominal.', true);
    try {
      const row = await api('simpanTransaksi', { tx: { Jenis: 'Transfer', Tanggal: $('#sTgl').value || hariIni(), Akun: $('#sDari').value, AkunTujuan: nama,
        Nominal: n, Metode: tuju.Jenis === 'Tunai' && (akunObj($('#sDari').value) || {}).Jenis === 'Tunai' ? 'Tunai' : 'Transfer', Biaya: 0, LayananBiaya: '',
        Keterangan: $('#sKet').value.trim() || 'Sisihkan', Sumber: 'Sisihkan' } });
      S.tx.unshift(row); S.tx.sort((a, b) => (b.Tanggal + b.DibuatPada).localeCompare(a.Tanggal + a.DibuatPada));
      tutupModal(); toast(`${rp(n)} disisihkan ke ${nama} ✓`); renderAktif();
    } catch (e) { toast(e.message, true); }
  };
  setTimeout(() => $('#sNom').focus(), 50);
}

// ---------------------------------------------------------------- cocokkan saldo
const PECAHAN = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100];
function lastPec(a) { try { return JSON.parse(a.Pecahan || '{}'); } catch (e) { return {}; } }
function formCocok(nama) {
  const a = S.akun.find((x) => x.Nama === nama); if (!a) return;
  const c = statusCocok(a);
  modal(`<h3>Cocokkan saldo — ${esc(a.Nama)}</h3>
    <p class="muted small">${a.Jenis === 'Tunai' ? 'Hitung uang fisiknya, lalu masukkan totalnya (atau isi per pecahan).' : 'Buka m-banking/e-wallet, lalu masukkan saldo yang tertera.'} ${a.TglCocok ? `Terakhir cocok ${esc(a.TglCocok)} (saldo ${rp(a.SaldoCocok)}).` : 'Belum pernah dicocokkan.'}</p>
    <div class="row2"><label>Per tanggal<input id="cTgl" type="date" value="${hariIni()}"></label>
    <label>${a.Jenis === 'Tunai' ? 'Uang fisik' : 'Saldo di bank'} (Rp)<input id="cSaldo" inputmode="numeric" class="big" placeholder="0"></label></div>
    <button type="button" class="btn small" id="cNol" style="margin:-4px 0 10px">${a.Jenis === 'Tunai' ? 'Uangnya habis / kosong (Rp0)' : 'Saldo Rp0'}</button>
    ${a.Jenis === 'Tunai' ? `<details id="cPec" ${a.Pecahan ? 'open' : ''}><summary>🧮 Hitung per pecahan</summary><div class="pec">${PECAHAN.map((d) => `<label>${d >= 1000 ? rpPendek(d) : d}<input inputmode="numeric" data-d="${d}" value="${(lastPec(a)[d] || '')}" placeholder="0"></label>`).join('')}</div>
      <div class="small muted">Isi jumlah lembar/keping. Rincian ikut tersimpan saat saldo ditandai cocok.</div></details>` : ''}
    <div id="cHasil" class="rekon">Isi saldo untuk melihat selisih.</div>
    <div id="cAksi"></div>
    <button class="btn block" data-tutup style="margin-top:10px">Tutup</button>`);
  const minus = $('#cSaldo');
  minus.addEventListener('input', () => {
    const neg = minus.value.trim().startsWith('-'), ada = /\d/.test(minus.value), n = angka(minus.value);
    // angka 0 tetap ditampilkan (saldo/uang fisik boleh kosong = Rp0)
    minus.value = ada ? (neg && n ? '-' : '') + n.toLocaleString('id-ID') : (neg ? '-' : '');
    hitung();
  });
  $('#cNol').onclick = () => { minus.value = '0'; $$('#cPec input').forEach((i) => (i.value = '')); pec = {}; hitung(); };
  $('#cTgl').addEventListener('input', hitung);
  let pec = null;
  const dariPec = () => {
    pec = {}; let tot = 0, diisi = false;
    $$('#cPec input').forEach((i) => { if (/\d/.test(i.value)) diisi = true; const q = angka(i.value); if (q) { pec[i.dataset.d] = q; tot += q * +i.dataset.d; } });
    minus.value = diisi ? tot.toLocaleString('id-ID') : ''; hitung();
  };
  $$('#cPec input').forEach((i) => i.addEventListener('input', dariPec));
  if (a.Jenis === 'Tunai' && a.Pecahan) dariPec();
  function hitung() {
    const raw = minus.value.trim(); if (!raw || raw === '-') { $('#cHasil').textContent = 'Isi saldo bank untuk melihat selisih.'; $('#cAksi').innerHTML = ''; return; }
    const bank = (raw.startsWith('-') ? -1 : 1) * angka(raw), tgl = $('#cTgl').value || hariIni();
    const app = hitungSaldo(S.akun, S.tx, tgl)[a.Nama] || 0, d = bank - app;
    $('#cHasil').className = 'rekon ' + (d === 0 ? 'ok' : 'beda');
    $('#cHasil').innerHTML = `Saldo aplikasi per ${esc(tgl)}: <b>${rp(app)}</b><br>${a.Jenis === 'Tunai' ? 'Uang fisik' : 'Saldo bank'}: <b>${rp(bank)}</b><br>` +
      (d === 0 ? '<b>✓ Cocok</b>' : `<b>Selisih ${d > 0 ? '+' : ''}${rp(d)}</b> — ${d > 0 ? 'ada uang masuk yang belum tercatat' : 'ada pengeluaran/biaya yang belum tercatat'}.`);
    $('#cAksi').innerHTML = d === 0 ? '<button class="btn primary block" id="cOk">✓ Tandai cocok</button>' :
      `<p class="small muted">Sebaiknya cari dulu transaksi yang terlewat. Jika tidak ketemu, buat penyesuaian (tidak dihitung sebagai belanja).</p>
      <div class="row2"><button class="btn" id="cMutasi">📄 Impor mutasi</button><button class="btn" id="cLihat">📜 Lihat transaksi</button></div>
      <button class="btn primary block" id="cAdj" style="margin-top:8px">Buat penyesuaian ${d > 0 ? '+' : '−'}${rp(Math.abs(d))}</button>`;
    const kirim = async (adj) => {
      try {
        const r = await api('cocokkanSaldo', { akun: a.Nama, tanggal: tgl, saldoBank: bank, penyesuaian: adj, pecahan: pec });
        if (r.tx) S.tx.unshift(r.tx);
        S.akun = S.akun.map((x) => (x.ID === r.akun.ID ? r.akun : x));
        S.tx.sort((x, y) => (y.Tanggal + y.DibuatPada).localeCompare(x.Tanggal + x.DibuatPada));
        tutupModal(); toast(r.selisih === 0 ? 'Saldo cocok ✓' : 'Penyesuaian dibuat, saldo kini cocok ✓'); renderAktif();
      } catch (e) { toast(e.message, true); }
    };
    if ($('#cOk')) $('#cOk').onclick = () => kirim(false);
    if ($('#cAdj')) $('#cAdj').onclick = () => { if (confirm(`Buat transaksi penyesuaian ${rp(Math.abs(d))} untuk ${a.Nama}?`)) kirim(true); };
    if ($('#cMutasi')) $('#cMutasi').onclick = () => { tutupModal(); tampil('catat'); MUT = { akun: a.Nama }; $('#inMutasi').click(); };
    if ($('#cLihat')) $('#cLihat').onclick = () => { tutupModal(); $('#rAkun').value = a.Nama; $('#rBulan').value = tgl.slice(0, 7); tampil('riwayat'); };
  }
  setTimeout(() => minus.focus(), 50);
}

// ---------------------------------------------------------------- riwayat
function filterRiwayat() {
  const q = $('#rCari').value.trim().toLowerCase(), bln = $('#rBulan').value, ak = $('#rAkun').value, j = $('#rJenis').value;
  return S.tx.filter((t) => (!bln || t.Tanggal.startsWith(bln)) && (!j || (j === 'TT' ? isTT(t) : j === 'PS' ? isPenyesuaian(t) : t.Jenis === j)) &&
    (!ak || t.Akun === ak || t.AkunTujuan === ak) &&
    (!q || [t.Keterangan, t.Kategori, t.Akun, t.AkunTujuan, t.Metode, t.Pencatat].join(' ').toLowerCase().includes(q)));
}
function renderRiwayat() {
  const list = filterRiwayat();
  const r = { masuk: 0, keluar: 0, biaya: 0 };
  list.forEach((t) => { r.biaya += +t.Biaya || 0; if (t.Jenis === 'Pemasukan') r.masuk += +t.Nominal; else if (t.Jenis === 'Pengeluaran') r.keluar += +t.Nominal; });
  $('#rRingkas').textContent = `${list.length} transaksi · masuk ${rp(r.masuk)} · keluar ${rp(r.keluar)} · biaya ${rp(r.biaya)}`;
  let html = '', hari = '';
  list.slice(0, 400).forEach((t) => {
    if (t.Tanggal !== hari) { hari = t.Tanggal; html += `<div class="day">${tglIndo(hari)}</div>`; }
    html += itemTx(t);
  });
  if (list.length > 400) html += '<div class="empty">Menampilkan 400 teratas, persempit filter.</div>';
  $('#rList').innerHTML = html || '<div class="empty">Tidak ada transaksi.</div>';
}

// ---------------------------------------------------------------- laporan
function barList(data, opt = {}) {
  if (!data.length) return '<div class="empty">Tidak ada data.</div>';
  const max = Math.max(...data.map((d) => d.v));
  const tot = data.reduce((s, d) => s + d.v, 0);
  return data.map((d) => {
    const w = (d.v / max) * 58;
    return `<div class="bar-row" title="${esc(d.k)}: ${rp(d.v)} (${(d.v / tot * 100).toFixed(1)}%)"><div class="nm">${esc(d.k)}</div>
      <div class="bar-track"><div class="bar-fill" style="width:${w}%;${opt.warna ? 'background:' + opt.warna : ''}"></div>
      <div class="bar-val" style="left:calc(${w}% + 6px)">${rpPendek(d.v)} <span class="muted">${(d.v / tot * 100).toFixed(0)}%</span></div></div></div>`;
  }).join('');
}
function kartu(judul, sub, isi, tabel) {
  return `<div class="card"><div class="chart-title">${judul}</div>${sub ? `<div class="chart-sub">${sub}</div>` : ''}${isi}${tabel || ''}</div>`;
}
function tabelData(head, rows) {
  return `<details><summary>Lihat tabel</summary><table class="tbl"><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></details>`;
}
function svgTren(bulan) {
  const W = 340, H = 170, L = 40, B = 22, T = 10;
  const max = Math.max(1, ...bulan.flatMap((b) => [b.masuk, b.keluar]));
  const step = (W - L) / bulan.length, bw = Math.min(16, step / 2 - 4);
  const y = (v) => T + (H - T - B) * (1 - v / max);
  let g = '';
  [0, 0.5, 1].forEach((f) => { const yy = y(max * f); g += `<line x1="${L}" x2="${W}" y1="${yy}" y2="${yy}" stroke="var(--line)"/><text x="${L - 4}" y="${yy + 4}" font-size="10" text-anchor="end" fill="var(--text2)">${rpPendek(max * f)}</text>`; });
  bulan.forEach((b, i) => {
    const x = L + i * step + step / 2;
    const bar = (v, dx, col) => v ? `<path d="M${x + dx},${y(0)} V${y(v) + 4} q0,-4 4,-4 h${bw - 8} q4,0 4,4 V${y(0)} Z" fill="${col}"/>` : '';
    g += `<g class="tg" data-i="${i}"><rect x="${x - step / 2}" y="${T}" width="${step}" height="${H - T}" fill="transparent"/>
      ${bar(b.masuk, -bw - 1, 'var(--masuk)')}${bar(b.keluar, 1, 'var(--keluar)')}
      <text x="${x}" y="${H - 6}" font-size="10.5" text-anchor="middle" fill="var(--text2)">${NAMA_BLN[+b.ym.slice(5) - 1]}</text></g>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Tren pemasukan dan pengeluaran 6 bulan">${g}</svg>`;
}
function renderLaporan() {
  const ym = $('#lBulan').value || bulanIni();
  const tx = S.tx.filter((t) => t.Tanggal.startsWith(ym));
  const r = ringkasBulan(S.tx, ym);
  const prev = ringkasBulan(S.tx, geserBulan(ym, -1));
  const delta = (a, b) => b ? ((a - b) / b * 100).toFixed(0) + '% vs bln lalu' : '—';
  const jmlHari = new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate();
  const hariBerjalan = ym === bulanIni() ? new Date().getDate() : jmlHari;
  const rata = (r.keluar + r.totalBiaya) / hariBerjalan;
  const tabungan = r.masuk ? (r.selisih / r.masuk * 100).toFixed(0) + '%' : '—';

  const keluar = tx.filter((t) => t.Jenis === 'Pengeluaran');
  const bulan = []; for (let i = 5; i >= 0; i--) { const b = geserBulan(ym, -i); const x = ringkasBulan(S.tx, b); bulan.push({ ym: b, masuk: x.masuk, keluar: x.keluar + x.totalBiaya }); }
  const perKat = kelompok(keluar.filter((t) => !isBiayaBank(t) && !isPenyesuaian(t)), (t) => t.Kategori || '(tanpa kategori)', (t) => +t.Nominal);
  const perKatMasuk = kelompok(tx.filter((t) => t.Jenis === 'Pemasukan' && !isPenyesuaian(t)), (t) => t.Kategori || '(tanpa kategori)', (t) => +t.Nominal);
  const perMetode = kelompok(tx.filter((t) => t.Jenis !== 'Pemasukan' && !isPenyesuaian(t)), (t) => t.Metode, (t) => (t.Jenis === 'Pengeluaran' ? +t.Nominal : 0) + (+t.Biaya || 0));
  const perBiaya = kelompok([...tx.filter((t) => +t.Biaya).map((t) => ({ k: t.LayananBiaya || t.Metode + ' (lainnya)', v: +t.Biaya })),
    ...keluar.filter(isBiayaBank).map((t) => ({ k: 'Potongan bank (mutasi)', v: +t.Nominal }))], (x) => x.k, (x) => x.v);
  const perOrang = kelompok(keluar.filter((t) => !isPenyesuaian(t)), (t) => t.Pencatat, (t) => +t.Nominal + (+t.Biaya || 0));
  const bunga = tx.filter((t) => t.Jenis === 'Pemasukan' && t.Kategori === S.conf.katBunga).reduce((s, t) => s + +t.Nominal, 0);
  const top = [...keluar.filter((t) => !isPenyesuaian(t))].sort((a, b) => b.Nominal - a.Nominal).slice(0, 5);

  // arus per akun
  const arus = {};
  S.akun.forEach((a) => (arus[a.Nama] = { masuk: 0, keluar: 0 }));
  tx.forEach((t) => efek(t).forEach(([a, d]) => { if (arus[a]) d >= 0 ? (arus[a].masuk += d) : (arus[a].keluar -= d); }));
  const saldoAkhir = hitungSaldo(S.akun, S.tx, ym + '-31');


  const nilai = penilaianBulan(S.tx, ym);
  const tb = ditabung(S.tx, ym);
  const ttList = keluar.filter(isTT).sort((a, b) => b.Nominal - a.Nominal);
  const ttBulan = bulan.map((b) => ({ k: labelBulan(b.ym), v: ringkasBulan(S.tx, b.ym).takTerduga }));
  const ttRata = ttBulan.reduce((s, x) => s + x.v, 0) / 6;
  const rutinBulan = bulan.map((b) => { const x = ringkasBulan(S.tx, b.ym); return x.rutin + x.totalBiaya; }).filter(Boolean);
  const rutinRata = rutinBulan.length ? rutinBulan.reduce((a, b) => a + b, 0) / rutinBulan.length : 0;
  const saldoNow = hitungSaldo(S.akun, S.tx);
  const danaDarurat = aktif(S.akun).filter((a) => a.Pos === 'Dana Darurat').reduce((s, a) => s + saldoNow[a.Nama], 0);
  $('#lapIsi').innerHTML = `
    ${kartu('Boros atau hemat?', 'Belanja rutin = pengeluaran tanpa yang ditandai tak terduga dan tanpa penyesuaian saldo, plus biaya admin. Dibandingkan pada tanggal yang sama.', htmlPenilaian(nilai))}
    <div class="kpi">
      <div class="card"><div class="lb">Pemasukan</div><div class="vl">${rp(r.masuk)}</div><div class="ds">${delta(r.masuk, prev.masuk)}</div></div>
      <div class="card"><div class="lb">Pengeluaran</div><div class="vl">${rp(r.keluar)}</div><div class="ds">rutin ${rp(r.rutin)} · tak terduga ${rp(r.takTerduga)} · dari simpanan ${rp(r.dariSimpanan)}</div></div>
      <div class="card"><div class="lb">Biaya bank & admin</div><div class="vl">${rp(r.totalBiaya)}</div><div class="ds">transfer ${rp(r.biaya)} · potongan ${rp(r.biayaBank)}</div></div>
      <div class="card"><div class="lb">Selisih (tabungan)</div><div class="vl" style="color:${r.selisih < 0 ? 'var(--crit)' : 'inherit'}">${rp(r.selisih)}</div><div class="ds">rasio tabungan ${tabungan}</div></div>
      <div class="card"><div class="lb">Rata-rata keluar/hari</div><div class="vl">${rp(rata)}</div><div class="ds">${ym === bulanIni() ? 'proyeksi sebulan ' + rp(rata * jmlHari) : jmlHari + ' hari'}</div></div>
      <div class="card"><div class="lb">Bunga/bagi hasil</div><div class="vl">${rp(bunga)}</div><div class="ds">bersih vs potongan bank ${rp(bunga - r.biayaBank)}</div></div>
      <div class="card"><div class="lb">Ditabung bersih</div><div class="vl">${rp(tb.bersih)}</div><div class="ds">ke pos simpanan ${rp(tb.masuk)} · diambil ${rp(tb.ambil)}</div></div>
      <div class="card"><div class="lb">Penyesuaian saldo</div><div class="vl">${rp(r.penyesuaian)}</div><div class="ds">selisih pencocokan, di luar laporan belanja</div></div>
    </div>
    ${kartu('Simpanan & celengan', 'Saldo, target, dan setoran bulan ini per akun simpanan', htmlSimpanan(ym))}
    ${kartu('⚡ Pengeluaran tak terduga', `Bulan ini ${rp(r.takTerduga)} · rata-rata 6 bulan ${rp(ttRata)}/bln`,
      (ttList.map(itemTx).join('') || '<div class="empty">Tidak ada pengeluaran tak terduga bulan ini.</div>') +
      '<div class="chart-sub" style="margin-top:10px">6 bulan terakhir</div>' + barList(ttBulan.filter((x) => x.v).length ? ttBulan : [], { warna: 'var(--keluar)' }) +
      (aktif(S.akun).some((a) => a.Pos === 'Dana Darurat') ? `<div class="rekon">Dana darurat (pos Dana Darurat): <b>${rp(danaDarurat)}</b>${rutinRata ? ` ≈ <b>${(danaDarurat / rutinRata).toFixed(1).replace('.', ',')} bulan</b> belanja rutin rata-rata (${rp(rutinRata)}/bln)` : ''}</div>` : '<div class="rekon">Belum ada akun dengan pos <b>Dana Darurat</b>. Atur di menu Atur › Akun bila punya rekening khusus dana darurat.</div>'))}
    ${kartu('Tren 6 bulan', 'Pemasukan vs pengeluaran (termasuk biaya)', `<div class="legend"><span><i style="background:var(--masuk)"></i>Pemasukan</span><span><i style="background:var(--keluar)"></i>Pengeluaran</span></div><div class="trend">${svgTren(bulan)}</div>`,
      tabelData(['Bulan', 'Masuk', 'Keluar', 'Selisih'], bulan.map((b) => [labelBulan(b.ym), rp(b.masuk), rp(b.keluar), rp(b.masuk - b.keluar)])))}
    ${kartu('Anggaran vs realisasi', labelBulan(ym), htmlAnggaran(ym) || '<div class="empty">Belum ada anggaran kategori.</div>')}
    ${kartu('Pengeluaran per kategori', 'Di luar biaya bank & admin', barList(perKat))}
    ${kartu('Pemasukan per kategori', '', barList(perKatMasuk))}
    ${kartu('Biaya bank & admin', 'Biaya transfer per layanan + potongan dari mutasi', barList(perBiaya, { warna: 'var(--biaya)' }))}
    ${kartu('Keluar per metode bayar', 'Tunai, QRIS, transfer, dll. (termasuk biaya)', barList(perMetode))}
    ${kartu('Siapa paling boros? 😅', 'Belanja rutin tiap anggota dibanding kebiasaannya sendiri (rata-rata ' + (penilaianOrang(S.tx, ym).nBase || 0) + ' bulan sebelumnya, s.d. tanggal yang sama)', htmlOrang(penilaianOrang(S.tx, ym)))}
    ${kartu('Arus per akun', labelBulan(ym) + ' (termasuk transfer antar akun)', `<table class="tbl"><tr><th>Akun</th><th>Masuk</th><th>Keluar</th><th>Saldo akhir</th></tr>${S.akun.filter((a) => arus[a.Nama].masuk || arus[a.Nama].keluar || a.Aktif !== false).map((a) => `<tr><td>${esc(a.Nama)}</td><td>${rp(arus[a.Nama].masuk)}</td><td>${rp(arus[a.Nama].keluar)}</td><td>${rp(saldoAkhir[a.Nama])}</td></tr>`).join('')}</table>`)}
    ${kartu('5 pengeluaran terbesar', '', top.map(itemTx).join('') || '<div class="empty">Tidak ada data.</div>')}`;
  const tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true; $('#lapIsi').appendChild(tip);
  $$('#lapIsi .tg').forEach((g) => {
    const b = bulan[+g.dataset.i];
    const show = (e) => { tip.hidden = false; tip.innerHTML = `<b>${labelBulan(b.ym)}</b><br>Masuk ${rp(b.masuk)}<br>Keluar ${rp(b.keluar)}`;
      const p = e.touches ? e.touches[0] : e; tip.style.left = Math.min(p.clientX + 10, innerWidth - 150) + 'px'; tip.style.top = (p.clientY - 70) + 'px'; };
    g.addEventListener('mousemove', show); g.addEventListener('touchstart', show, { passive: true });
    g.addEventListener('mouseleave', () => (tip.hidden = true));
  });
}
function htmlSimpanan(ym) {
  const saldo = hitungSaldo(S.akun, S.tx, ym + '-31');
  const ak = aktif(S.akun).filter((a) => (a.Pos || 'Harian') !== 'Harian');
  if (!ak.length) return '<div class="empty">Belum ada akun simpanan. Ubah Pos akun di menu Atur.</div>';
  const pakai = (n) => S.tx.filter((t) => t.Tanggal.startsWith(ym) && ((t.Jenis === 'Pengeluaran' && t.Akun === n) || (t.Jenis === 'Transfer' && t.Akun === n))).reduce((s, t) => s + +t.Nominal + (+t.Biaya || 0), 0);
  const rows = ak.map((a) => { const st = statSisihkan(a.Nama, ym), tg = infoTarget(a, saldo[a.Nama]);
    return `<tr><td>${esc(a.Nama)}<br><span class="muted">${esc(a.Pos)}</span></td><td>${rp(st.v)}<br><span class="muted">${st.n}×</span></td><td>${rp(pakai(a.Nama))}</td><td>${rp(saldo[a.Nama])}${tg ? `<br><span class="muted">${(tg.pct * 100).toFixed(0)}% target</span>` : ''}</td></tr>`; }).join('');
  const dipakai = S.tx.filter((t) => t.Tanggal.startsWith(ym) && dariSimpanan(t) && !isBiayaBank(t));
  return `<table class="tbl"><tr><th>Akun</th><th>Masuk</th><th>Dipakai</th><th>Saldo</th></tr>${rows}</table>` +
    (dipakai.length ? '<div class="chart-sub" style="margin-top:10px">Pengeluaran dibiayai dari simpanan (tidak dihitung boros)</div>' + dipakai.map(itemTx).join('') : '');
}
function unduhCSV() {
  const ym = $('#lBulan').value || bulanIni();
  const kol = ['Tanggal', 'Jenis', 'Akun', 'AkunTujuan', 'Kategori', 'Nominal', 'Metode', 'LayananBiaya', 'Biaya', 'Keterangan', 'TakTerduga', 'Pencatat', 'Sumber', 'BuktiURL'];
  const rows = S.tx.filter((t) => t.Tanggal.startsWith(ym)).sort((a, b) => a.Tanggal.localeCompare(b.Tanggal));
  const csv = [kol.join(';'), ...rows.map((t) => kol.map((k) => '"' + String(t[k] ?? '').replace(/"/g, '""') + '"').join(';'))].join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }));
  a.download = 'transaksi_' + ym + '.csv'; a.click();
}

// ---------------------------------------------------------------- pengaturan
const isAdmin = () => S.user && S.user.peran === 'admin';
function renderBuku() {
  const b = S.conf.buku || {};
  const lokasi = [
    [b.urlInduk, '📁', 'Folder buku keuangan', 'berisi spreadsheet & folder bukti'],
    [b.urlSheet || S.conf.urlSheet, '📊', 'Spreadsheet data', 'semua catatan; bisa dibuka & disalin sebagai cadangan'],
    [b.urlBukti, '🧾', 'Folder bukti transaksi', 'foto struk, slip, dan PDF mutasi']
  ].filter((x) => x[0]);
  $('#aBuku').innerHTML = `<div><b>${esc(b.nama || '')}</b><div class="muted small">Tersimpan di Google Drive kepala keluarga</div></div>
    <div class="lokasi">${lokasi.map(([u, ic, t, d]) => `<a class="lok" href="${esc(u)}" target="_blank" rel="noopener"><span class="ic">${ic}</span><span><b>${t}</b><br><span class="muted small">${d}</span></span><span class="go">↗</span></a>`).join('')}</div>
    ${isAdmin() ? `<label style="margin-top:10px">Link undangan anggota<div class="row-copy"><input readonly value="${esc(b.undangan)}" id="aLink"><button class="btn small" id="aSalin">Salin</button></div></label>
    <label>Kunci Gemini keluarga (untuk suara/foto/mutasi)<div class="row-copy"><input id="aKey" type="password" placeholder="${S.conf.aiAktif ? '•••••• (sudah diisi, isi untuk mengganti)' : 'tempel kunci dari aistudio.google.com'}"><button class="btn small" id="aKeySimpan">Simpan</button></div></label>
    <p class="muted small">Kunci tersimpan di spreadsheet keluarga sehingga anggota juga bisa memakai AI (dan bisa melihat kuncinya). <a href="bantuan.html#gemini" target="_blank">Cara membuat kunci gratis</a></p>` : ''}
    <button class="btn small btnGanti2" style="margin-top:6px">Ganti akun / buku</button>`;
  if ($('#aSalin')) $('#aSalin').onclick = async () => {
    try { if (navigator.share) await navigator.share({ title: 'Undangan buku keuangan', url: b.undangan }); else { await navigator.clipboard.writeText(b.undangan); toast('Link disalin'); } } catch (e) { }
  };
  if ($('#aKeySimpan')) $('#aKeySimpan').onclick = async () => {
    const k = $('#aKey').value.trim(); if (!k) return toast('Isi kuncinya dulu.', true);
    try { await api('simpanPengaturan', { geminiKey: k }); S.conf.aiAktif = true; toast('Kunci Gemini disimpan ✓'); renderAtur(); } catch (e) { toast(e.message, true); }
  };
  $('.btnGanti2').onclick = () => aksiLogin(async () => { Store.logout(); await Store.login('select_account'); await masukBuku(); });
}
function renderAtur() {
  renderBuku();
  $('#aUser').textContent = S.user.nama; $('#aPeran').textContent = S.user.peran;
  $('#aEmail').textContent = S.user.email;
  $('#aAIInfo').textContent = S.conf.aiAktif ? `AI aktif (model: ${Store.modelAktif || S.conf.model}; otomatis pindah ke model lain bila tidak tersedia)` : 'AI belum aktif — kepala keluarga perlu mengisi kunci Gemini di bawah.';
  const saldo = hitungSaldo(S.akun, S.tx);
  const bolehUbahAkun = (a) => isAdmin() || String(a.Pemilik || '').toLowerCase() === S.user.email;
  $('#aAkun').innerHTML = S.akun.map((a) => `<div class="item" data-sheet="Akun" data-id="${a.ID}" ${bolehUbahAkun(a) ? '' : 'data-ro="1"'}>
    <div class="ic">${a.Jenis === 'Tunai' ? '💵' : a.Jenis === 'E-Wallet' ? '📱' : '🏦'}</div>
    <div class="mid"><div class="t1">${esc(a.Nama)} ${a.Aktif === false ? '<span class="pill">nonaktif</span>' : ''}</div>
    <div class="t2"><span class="tag pt">${esc(a.Pos || 'Harian')}</span>${esc([a.Bank, a.NoRekening ? 'No. ' + a.NoRekening : '', a.AtasNama].filter(Boolean).join(' · '))}</div>
    <div class="t2">Saldo awal ${rp(a.SaldoAwal)} per ${esc(a.TglSaldoAwal)} · pemilik ${esc(String(a.Pemilik || '-').split('@')[0])}</div></div>
    <div class="amt">${rp(saldo[a.Nama])}</div></div>`).join('') || '<div class="empty">Belum ada akun.</div>';
  $('#aKategori').innerHTML = ['Pengeluaran', 'Pemasukan'].map((tp) => `<div class="day">${tp}</div>` + S.kategori.filter((k) => k.Tipe === tp).map((k) =>
    `<div class="item" data-sheet="Kategori" data-id="${k.ID}" ${isAdmin() ? '' : 'data-ro="1"'}><div class="mid"><div class="t1">${esc(k.Nama)} ${k.Aktif === false ? '<span class="pill">nonaktif</span>' : ''}</div></div>
     <div class="amt">${+k.Anggaran ? rp(k.Anggaran) + '<span class="fee">anggaran/bln</span>' : ''}</div></div>`).join('')).join('');
  $('#aBiaya').innerHTML = S.biaya.map((b) => `<div class="item" data-sheet="Biaya" data-id="${b.ID}" ${isAdmin() ? '' : 'data-ro="1"'}>
    <div class="mid"><div class="t1">${esc(b.Layanan)} ${b.Aktif === false ? '<span class="pill">nonaktif</span>' : ''}</div>
    <div class="t2">${esc(b.Metode)}${b.Otomatis ? ' · otomatis: ' + esc(b.Otomatis) : ''}${b.Keterangan ? ' · ' + esc(b.Keterangan) : ''}</div></div>
    <div class="amt">${rp(b.Nominal)}</div></div>`).join('');
  $$('[data-tambah]').forEach((b) => (b.hidden = b.dataset.tambah !== 'Akun' && !isAdmin()));
  $('#secAnggota').hidden = !isAdmin();
  if (isAdmin()) renderAnggota();
}
function renderAnggota() {
  $('#aAnggota').innerHTML = S.pengguna.map((u) => `<div class="item" data-user="${u.ID}"><div class="ic">👤</div>
    <div class="mid"><div class="t1">${esc(u.Nama)} <span class="pill">${esc(u.Peran)}</span> ${u.Aktif ? '' : '<span class="pill">nonaktif</span>'}</div><div class="t2">${esc(u.Email)}</div></div></div>`).join('');
}

const FORM_MASTER = {
  Akun: [['Nama', 'Nama akun (unik)', 'text', 'mis. BRI Ayah'], ['Jenis', 'Jenis', ['Bank', 'E-Wallet', 'Tunai', 'Lainnya']],
    ['Pos', 'Pos (tujuan uang di akun ini)', POS_DEFAULT], ['Bank', 'Bank / penyedia', 'text', 'mis. BRI, BSI, DANA'], ['NoRekening', 'No. rekening / no. HP e-wallet', 'numeric', ''],
    ['AtasNama', 'Atas nama', 'text', ''], ['SaldoAwal', 'Saldo awal (Rp)', 'money', '0'],
    ['TglSaldoAwal', 'Saldo awal per tanggal', 'date'], ['Target', 'Target saldo (opsional, untuk celengan/tabungan)', 'money', '0'], ['TglTarget', 'Target tercapai pada tanggal (opsional)', 'date'], ['Aktif', 'Aktif', 'check']],
  Kategori: [['Nama', 'Nama kategori', 'text'], ['Tipe', 'Tipe', ['Pengeluaran', 'Pemasukan']],
    ['Anggaran', 'Anggaran per bulan (Rp, 0 = tanpa)', 'money', '0'], ['Aktif', 'Aktif', 'check']],
  Biaya: [['Layanan', 'Nama layanan', 'text', 'mis. BI-FAST'], ['Metode', 'Untuk metode', null],
    ['Nominal', 'Tarif (Rp)', 'money', '0'], ['Otomatis', 'Pilih otomatis saat', ['', 'Sesama bank', 'Antar bank', 'Selalu']],
    ['Keterangan', 'Keterangan', 'text'], ['Aktif', 'Aktif', 'check']]
};
function formMaster(sheet, id) {
  const data = id ? S[{ Akun: 'akun', Kategori: 'kategori', Biaya: 'biaya' }[sheet]].find((x) => x.ID === id) : { Aktif: true, TglSaldoAwal: hariIni(), Pos: 'Harian' };
  const ro = id && document.querySelector(`[data-sheet="${sheet}"][data-id="${id}"]`)?.dataset.ro;
  const fields = FORM_MASTER[sheet].map(([k, lbl, tipe, ph]) => {
    const v = data[k] ?? '';
    if (tipe === null) tipe = S.metode;
    if (Array.isArray(tipe)) return `<label>${lbl}<select name="${k}">${tipe.map((o) => `<option ${o === v ? 'selected' : ''} value="${esc(o)}">${esc(o || '—')}</option>`).join('')}</select></label>`;
    if (tipe === 'check') return `<label class="chk"><input type="checkbox" name="${k}" ${v !== false ? 'checked' : ''}> ${lbl}</label>`;
    if (tipe === 'money') return `<label>${lbl}<input name="${k}" inputmode="numeric" data-money value="${+v ? (+v).toLocaleString('id-ID') : ''}" placeholder="${ph || ''}"></label>`;
    return `<label>${lbl}<input name="${k}" type="${tipe === 'date' ? 'date' : 'text'}" ${tipe === 'numeric' ? 'inputmode="numeric"' : ''} value="${esc(v)}" placeholder="${esc(ph || '')}"></label>`;
  }).join('');
  modal(`<h3>${id ? 'Ubah' : 'Tambah'} ${sheet}</h3>${ro ? '<p class="note">Hanya pemilik atau admin yang bisa mengubah.</p>' : ''}
    <form id="fm">${fields}${sheet === 'Akun' && id ? '<p class="muted small">Saldo awal = saldo pada tanggal tersebut; transaksi sebelum tanggal itu tidak dihitung untuk akun ini.</p>' : ''}
    <div class="row2"><button type="button" class="btn" data-tutup>Batal</button><button class="btn primary" ${ro ? 'disabled' : ''}>Simpan</button></div></form>`);
  $$('#fm [data-money]').forEach(formatUang);
  $('#fm').onsubmit = async (e) => {
    e.preventDefault();
    const d = { ID: id || undefined };
    FORM_MASTER[sheet].forEach(([k, , tipe]) => {
      const el = $('#fm').elements[k];
      d[k] = tipe === 'check' ? el.checked : tipe === 'money' ? angka(el.value) : el.value.trim();
    });
    try {
      const row = await api('simpanMaster', { sheet, data: d });
      await muat(true); tutupModal(); toast(sheet + ' disimpan ✓'); renderAtur();
      return row;
    } catch (err) { toast(err.message, true); }
  };
}
function formAnggota(id) {
  const u = id ? S.pengguna.find((x) => x.ID === id) : null;
  modal(`<h3>${u ? 'Ubah' : 'Tambah'} anggota</h3>
    <form id="fa">${u ? `<p class="muted small">${esc(u.Email)}</p>` : '<label>Email Gmail<input name="email" type="email" required placeholder="nama@gmail.com"></label>'}
    <label>Nama panggilan<input name="nama" value="${esc(u ? u.Nama : '')}" placeholder="mis. Ibu"></label>
    <label>Peran<select name="peran"><option value="anggota">anggota</option><option value="admin" ${u && u.Peran === 'admin' ? 'selected' : ''}>admin</option></select></label>
    <p class="muted small">Anggota bisa mencatat transaksi & menambah akun. Admin juga mengatur kategori, tarif biaya, dan anggota. Email ini otomatis mendapat email undangan dan akses <b>edit</b> ke spreadsheet & folder bukti (diperlukan agar bisa mencatat). Menonaktifkan anggota mencabut aksesnya.</p>
    <div class="row2"><button type="button" class="btn" data-tutup>Batal</button><button class="btn primary">Simpan</button></div>
    ${u ? `<button type="button" class="btn ${u.Aktif ? 'danger' : ''} block" id="faAktif" style="margin-top:10px">${u.Aktif ? 'Nonaktifkan (cabut akses)' : 'Aktifkan lagi'}</button>` : ''}</form>`);
  const kirim = async (p) => {
    try { const r = await api('kelolaPengguna', p); S.pengguna = r.pengguna; tutupModal(); renderAnggota();
      toast(r.catatan ? 'Tersimpan, tapi berbagi akses gagal: ' + r.catatan : 'Tersimpan ✓', !!r.catatan); } catch (e) { toast(e.message, true); }
  };
  $('#fa').onsubmit = (e) => { e.preventDefault(); const f = e.target.elements;
    kirim(u ? { aksi: 'ubah', id, nama: f.nama.value, peran: f.peran.value } : { aksi: 'tambah', email: f.email.value, nama: f.nama.value, peran: f.peran.value }); };
  if (u) $('#faAktif').onclick = () => kirim({ aksi: 'aktif', id, aktif: !u.Aktif });
}

// ---------------------------------------------------------------- modal & input uang
function modal(html) { $('#modalBox').innerHTML = html; $('#modal').hidden = false; }
function tutupModal() { $('#modal').hidden = true; $('#modalBox').innerHTML = ''; }
function formatUang(el) {
  el.addEventListener('input', () => { const n = angka(el.value); el.value = n ? n.toLocaleString('id-ID') : ''; });
}

// ---------------------------------------------------------------- event
function pasangEvent() {
  $$('[data-go]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); if (b.dataset.go === 'catat' && viewAktif !== 'catat') resetForm(); tampil(b.dataset.go); }));
  $('#btnSync').onclick = () => muat().then(() => toast('Data diperbarui')).catch((e) => toast(e.message, true));
  $$('#segJenis button').forEach((b) => (b.onclick = () => { F.biayaManual = false; setJenis(b.dataset.j); }));
  [$('#fNominal'), $('#fBiaya')].forEach(formatUang);
  $('#fNominal').addEventListener('input', dampak);
  $('#fBiaya').addEventListener('input', () => { F.biayaManual = true; dampak(); });
  $('#fLayanan').onchange = () => { F.biayaManual = true; const b = S.biaya.find((x) => x.Layanan === $('#fLayanan').value);
    $('#fBiaya').value = b && +b.Nominal ? (+b.Nominal).toLocaleString('id-ID') : ''; dampak(); };
  ['#fAkun', '#fTujuan', '#fMetode'].forEach((s) => $(s).addEventListener('change', () => { saranBiaya(); dampak(); infoTransfer(); }));
  $('#fTx').onsubmit = simpanForm;
  $('#btnBatal').onclick = () => { F.antrian = []; renderAntrian(); const e = !!F.editId; resetForm(); if (e) tampil('riwayat'); };
  $('#btnHapusTx').onclick = hapusTx;
  $('#btnMic').onclick = mulaiSuara;
  $('#btnFoto').onclick = () => $('#inFoto').click();
  $('#inFoto').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { const b = await kompres(f); pasangBukti(b); prosesAI({ gambar: { base64: b.base64, mime: b.mime } }); } catch (er) { toast(er.message, true); }
  };
  $('#btnTambahFoto').onclick = () => $('#inBukti').click();
  $('#inBukti').onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) pasangBukti(await kompres(f)); };
  $('#btnHapusBukti').onclick = () => { F.bukti = null; F.hapusBukti = F.buktiLama; $('#buktiWrap').hidden = true; };
  $('#btnProsesAI').onclick = () => prosesAI(F.bukti ? { gambar: F.bukti } : {});
  $('#btnMutasi').onclick = mulaiMutasi;
  $('#inMutasi').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; prosesFileMutasi(f); };
  ['#rCari', '#rBulan', '#rAkun', '#rJenis'].forEach((s) => $(s).addEventListener('input', renderRiwayat));
  $('#lBulan').value = bulanIni(); $('#lBulan').addEventListener('input', renderLaporan);
  $('#btnCSV').onclick = unduhCSV;
  document.addEventListener('click', (e) => {
    const it = e.target.closest('.item[data-id]:not([data-sheet])'); if (it && !e.target.closest('.modal')) return editTx(it.dataset.id);
    const m = e.target.closest('.item[data-sheet]'); if (m) return formMaster(m.dataset.sheet, m.dataset.id);
    const u = e.target.closest('.item[data-user]'); if (u) return formAnggota(u.dataset.user);
    const ck = e.target.closest('[data-cocok]'); if (ck) return formCocok(ck.dataset.cocok);
    const sh = e.target.closest('[data-sisih]'); if (sh) return formSisih(sh.dataset.sisih);
    if (e.target.closest('[data-tutup]') || e.target.id === 'modal') tutupModal();
  });
  $$('[data-tambah]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); formMaster(b.dataset.tambah); }));
  $('#btnTambahAnggota').onclick = () => formAnggota();
  $('#btnLogout').onclick = () => keluarLokal();
}

// ---------------------------------------------------------------- start
(async function start() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
  pasangEvent(); pasangLogin();
  $('#fTanggal').value = hariIni();
  if (!GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID.includes('ISI_')) { layarLogin('masuk', 'GOOGLE_CLIENT_ID di config.js belum diisi.'); return; }
  layarLogin('masuk');
  loading(true);
  let pulih = false;
  try { pulih = await Store.init(); } catch (e) { }
  loading(false);
  if (pulih) await aksiLogin(masukBuku);
})();
