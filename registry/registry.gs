/**
 * REGISTRY KEPALA KELUARGA (opsional) — milik pengelola aplikasi: Naredu Digital Solutions (unit usaha PT Naredu Futura Prima Solusi).
 * Hanya mencatat SIAPA yang mendaftar sebagai kepala keluarga.
 * TIDAK menerima/menyimpan data keuangan, ID spreadsheet, atau anggota keluarga.
 *
 * Pasang: buat spreadsheet baru > Ekstensi > Apps Script > tempel file ini >
 * Deploy > Web app (Execute as: Me, Who has access: Anyone) > salin URL ke REGISTRY_URL di config.js.
 */
const CLIENT_ID = 'ISI_CLIENT_ID.apps.googleusercontent.com'; // sama dengan config.js

function doPost(e) {
  let out;
  try {
    const p = JSON.parse(e.postData.contents || '{}');
    if (!p.accessToken) throw new Error('token kosong');
    // Pastikan token memang diterbitkan untuk aplikasi ini, lalu ambil email pemiliknya.
    const info = JSON.parse(UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?access_token=' + encodeURIComponent(p.accessToken),
      { muteHttpExceptions: true }).getContentText());
    if (info.aud !== CLIENT_ID && info.azp !== CLIENT_ID) throw new Error('token bukan untuk aplikasi ini');
    if (!info.email || String(info.email_verified) !== 'true') throw new Error('email tidak terverifikasi');

    const lock = LockService.getScriptLock(); lock.waitLock(10000);
    try {
      const sh = sheet_();
      const email = String(info.email).toLowerCase();
      const v = sh.getDataRange().getValues();
      const idx = v.findIndex(function (r) { return String(r[0]).toLowerCase() === email; });
      const now = new Date();
      if (idx > 0) {
        sh.getRange(idx + 1, 3, 1, 2).setValues([[now, Number(v[idx][3] || 1) + 1]]);
      } else {
        sh.appendRow([email, String(p.keluarga || '').slice(0, 80), now, 1]);
      }
    } finally { lock.releaseLock(); }
    out = { ok: true };
  } catch (err) {
    out = { ok: false, error: String(err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName('KepalaKeluarga');
  if (!sh) {
    sh = ss.insertSheet('KepalaKeluarga');
    sh.appendRow(['Email', 'NamaKeluarga', 'TerakhirMembuatBuku', 'JumlahBukuDibuat']);
    sh.setFrozenRows(1);
  }
  return sh;
}
