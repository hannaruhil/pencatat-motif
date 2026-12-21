'use strict';
/* =====================================================================
   Pencatat Motif — JEPARA WOODTECH (alat lapangan untuk peneliti)

   Di bengkel, dengan 1 HP:
     1. isi kartu entri (10 bidang wajib)  -> SKD langsung terlihat
     2. foto 3 sudut dengan PEMANDU (waterpass + sudut putar)
     3. ekspor 1 ZIP:  entri_motif.csv  (24 kolom = data/entri_motif.csv)
                       foto_asli/M01_depan.jpg, M01_samping.jpg, M01_detail.jpg ...
                       laporan_foto.csv (bukti setiap foto diambil dengan sudut yang sama)
   Di laptop: salin isi ZIP ke folder data/, lalu  python build.py

   Semua data disimpan di HP (IndexedDB). Tidak ada yang dikirim ke internet.
   ===================================================================== */

// ---------------------------------------------------------------------
// 1. KONSTANTA
// ---------------------------------------------------------------------
const VERSI = '1.5';

// Urutan kolom HARUS sama dengan data/entri_motif.csv (dibaca build.py)
const KOLOM = ['contoh', 'kode', 'nama_lokal', 'nama_indonesia', 'ciri_visual', 'varian', 'teknik', 'alat',
  'kayu', 'makna_cerita', 'perajin_nama', 'perajin_bengkel', 'perajin_kontak', 'lisensi', 'kode_izin',
  'bentuk_izin', 'tanggal_izin', 'pewawancara', 'tanggal_wawancara', 'tampil_nama', 'tampil_bengkel',
  'tampil_kontak', 'tampil_foto', 'catatan'];

// Kolom yang sama untuk semua motif dari perajin yang sama (bisa disalin)
const KOLOM_PERAJIN = ['perajin_nama', 'perajin_bengkel', 'perajin_kontak', 'lisensi', 'kode_izin',
  'bentuk_izin', 'tanggal_izin', 'tampil_nama', 'tampil_bengkel', 'tampil_kontak', 'tampil_foto'];

const SUDUT = ['depan', 'samping', 'detail'];
const NAMA_SUDUT = { depan: 'DEPAN', samping: 'SAMPING', detail: 'DETAIL' };
const NAMA_BIDANG = {
  1: 'Kode entri', 2: 'Nama motif', 3: 'Ciri visual & varian', 4: 'Teknik & alat', 5: 'Jenis kayu',
  6: 'Makna & cerita', 7: 'Perajin', 8: 'Foto & lisensi', 9: 'Izin & tanggal', 10: 'Pewawancara & tanggal',
};

// Setelan protokol foto (disimpan di HP)
// protokol 2 (17 Nov 2026): batas dilonggarkan (miring ±3°, putar ±5°) setelah uji di HP asli
const SETELAN_AWAL = { samping: 45, tolMiring: 3, tolPutar: 5, timer: true, protokol: 2 };
const setelan = (() => {
  try {
    const lama = JSON.parse(localStorage.getItem('pencatat.setelan') || '{}');
    if (lama.protokol !== SETELAN_AWAL.protokol) { delete lama.tolMiring; delete lama.tolPutar; }
    return { ...SETELAN_AWAL, ...lama, protokol: SETELAN_AWAL.protokol };
  } catch (e) { return { ...SETELAN_AWAL }; }
})();
function simpanSetelan() {
  try { localStorage.setItem('pencatat.setelan', JSON.stringify(setelan)); } catch (e) { /* abaikan */ }
}

// ---------------------------------------------------------------------
// 2. ALAT BANTU KECIL
// ---------------------------------------------------------------------
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const rad = d => d * Math.PI / 180;
const deg = r => r * 180 / Math.PI;
const batas = (x, a, b) => Math.min(b, Math.max(a, x));
const isi = t => (t == null ? '' : String(t)).trim();
const pisah = t => isi(t).split(/[;\n]/).map(s => s.trim()).filter(Boolean);   // "jati; mahoni" -> [..]
const putar180 = x => ((x % 360) + 540) % 360 - 180;                           // sudut -> -180..180
const esc = t => isi(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dua = n => String(n).padStart(2, '0');

function hariIni() {
  const d = new Date();
  return `${d.getFullYear()}-${dua(d.getMonth() + 1)}-${dua(d.getDate())}`;
}
function jamSekarang() {
  const d = new Date();
  return `${hariIni()} ${dua(d.getHours())}:${dua(d.getMinutes())}:${dua(d.getSeconds())}`;
}
function tanggalSah(t) {             // sama dengan format yang diterima build.py
  t = isi(t);
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return !isNaN(new Date(t + 'T00:00'));
  return /^\d{1,2}[/.-]\d{1,2}[/.-]\d{4}$/.test(t);
}
const nomor = kode => { const m = /^[MI](\d+)$/i.exec(isi(kode)); return m ? parseInt(m[1], 10) : 0; };
const kodeBerikut = (huruf, daftar) => huruf + dua(Math.max(0, ...daftar.map(nomor)) + 1);
const urutKode = (a, b) => nomor(a.kode) - nomor(b.kode);

let waktuPesan;
function pesan(teks, ms = 2800) {
  const el = $('#pesan');
  el.textContent = teks;
  el.classList.add('tampil');
  clearTimeout(waktuPesan);
  waktuPesan = setTimeout(() => el.classList.remove('tampil'), ms);
}

// Alamat sementara untuk menampilkan gambar dari HP (dibebaskan supaya memori tidak penuh)
const URL_GAMBAR = { daftar: [], form: [], prat: [] };
function buatURL(grup, blob) { const u = URL.createObjectURL(blob); URL_GAMBAR[grup].push(u); return u; }
function bebaskanURL(grup) { URL_GAMBAR[grup].forEach(u => URL.revokeObjectURL(u)); URL_GAMBAR[grup] = []; }

function tandaiUbah() { try { localStorage.setItem('pencatat.ubah', String(Date.now())); } catch (e) { /* */ } }
function angkaLS(k) { try { return +localStorage.getItem(k) || 0; } catch (e) { return 0; } }

// ---------------------------------------------------------------------
// 3. PENYIMPANAN DI HP (IndexedDB)
//    toko "entri": 1 objek per motif (kolom CSV + info tambahan berawalan _)
//    toko "foto" : kunci "M01_depan" -> { blob, thumb, info }
// ---------------------------------------------------------------------
let db;
function bukaDB() {
  return new Promise((ok, gagal) => {
    const r = indexedDB.open('pencatat-motif', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('entri', { keyPath: 'kode' });
      r.result.createObjectStore('foto');
    };
    r.onsuccess = () => { db = r.result; ok(); };
    r.onerror = () => gagal(r.error);
  });
}
function jalan(toko, mode, kerja) {
  return new Promise((ok, gagal) => {
    const t = db.transaction(toko, mode);
    const permintaan = kerja(t.objectStore(toko));
    t.oncomplete = () => ok(permintaan ? permintaan.result : undefined);
    t.onerror = t.onabort = () => gagal(t.error);
  });
}
const semuaEntri = () => jalan('entri', 'readonly', s => s.getAll());
const simpanEntri = e => jalan('entri', 'readwrite', s => s.put(e));
const ambilFoto = (kode, sudut) => jalan('foto', 'readonly', s => s.get(`${kode}_${sudut}`));
const simpanFoto = (kode, sudut, data) => jalan('foto', 'readwrite', s => s.put(data, `${kode}_${sudut}`));
function hapusEntri(kode) {
  return new Promise((ok, gagal) => {
    const t = db.transaction(['entri', 'foto'], 'readwrite');
    t.objectStore('entri').delete(kode);
    SUDUT.forEach(s => t.objectStore('foto').delete(`${kode}_${s}`));
    t.oncomplete = ok;
    t.onerror = () => gagal(t.error);
  });
}

// Keadaan aplikasi
const S = { entri: [], kunciFoto: new Set(), aktif: null, tersimpan: null, layar: 'daftar' };

async function muatSemua() {
  S.entri = (await semuaEntri()).sort(urutKode);
  S.kunciFoto = new Set(await jalan('foto', 'readonly', s => s.getAllKeys()));
}
const fotoAda = kode => SUDUT.filter(s => S.kunciFoto.has(`${kode}_${s}`));

// ---------------------------------------------------------------------
// 4. SKD — aturan SAMA dengan periksa_bidang() di build.py
// ---------------------------------------------------------------------
function periksa(e, foto) {
  const h = {};
  h[1] = [/^M\d{2}$/.test(isi(e.kode)), 'kode harus M + 2 angka'];
  h[2] = [!!(isi(e.nama_lokal) && isi(e.nama_indonesia)), 'tulis nama lokal dan nama Indonesia (boleh "sama")'];
  h[3] = [isi(e.ciri_visual).split(';').filter(c => c.trim()).length >= 2 && !!isi(e.varian),
    'minimal 2 ciri dan isi varian (atau "tidak ada varian")'];
  h[4] = [!!(isi(e.teknik) && isi(e.alat)), 'pilih teknik dan tulis minimal 1 alat'];
  h[5] = [!!isi(e.kayu), 'pilih minimal 1 jenis kayu'];
  const makna = isi(e.makna_cerita);
  h[6] = [!!makna && !makna.toLowerCase().includes('tidak mengetahui'), 'makna/cerita dari perajin belum ada'];
  h[7] = [!!(isi(e.perajin_nama) && isi(e.perajin_bengkel)), 'nama perajin dan nama bengkel'];
  const kurangFoto = SUDUT.filter(s => !foto.includes(s));
  const lisensiOk = ['terbatas', 'cc by-nc 4.0'].includes(isi(e.lisensi).toLowerCase());
  const a8 = [];
  if (kurangFoto.length) a8.push('foto belum ada: ' + kurangFoto.join(', '));
  if (!lisensiOk) a8.push('pilih lisensi');
  h[8] = [!a8.length, a8.join('; ')];
  h[9] = [/^I\d{2}$/.test(isi(e.kode_izin)) && ['tertulis', 'lisan'].includes(isi(e.bentuk_izin).toLowerCase())
    && tanggalSah(e.tanggal_izin), 'kode izin (I01…), bentuk izin, dan tanggal izin'];
  h[10] = [!!isi(e.pewawancara) && tanggalSah(e.tanggal_wawancara), 'pewawancara dan tanggal wawancara'];
  return h;
}
function hitungSKD(e) {
  const h = periksa(e, fotoAda(e.kode));
  const kurang = Object.entries(h).filter(([, v]) => !v[0])
    .map(([n, v]) => ({ no: +n, nama: NAMA_BIDANG[n], alasan: v[1] }));
  return { nilai: (10 - kurang.length) * 10, kurang };
}

// ---------------------------------------------------------------------
// 5. PINDAH LAYAR (tombol "kembali" Android ikut bekerja)
// ---------------------------------------------------------------------
function tampilLayar(nama) {
  S.layar = nama;
  ['daftar', 'form', 'kamera', 'setelan'].forEach(n => { $('#layar-' + n).hidden = n !== nama; });
  document.body.classList.toggle('kamera', nama === 'kamera');
}

window.addEventListener('popstate', async ev => {
  const st = ev.state || { layar: 'daftar' };
  if (S.layar === 'kamera') hentikanKamera();
  if (S.layar === 'form') await simpanSekarang();
  if (st.layar === 'form' && st.kode) return bukaForm(st.kode, true);
  if (st.layar === 'kamera') return history.back();
  if (st.layar === 'setelan') return bukaSetelan(true);
  S.aktif = null;
  tampilLayar('daftar');
  tampilDaftar();
});
document.addEventListener('click', ev => {
  if (ev.target.closest('[data-kembali]')) history.back();
});

// ---------------------------------------------------------------------
// 6. LAYAR DAFTAR
// ---------------------------------------------------------------------
let giliranDaftar = 0;
async function tampilDaftar() {
  const giliran = ++giliranDaftar;
  await muatSemua();
  if (giliran !== giliranDaftar) return;
  bebaskanURL('daftar');
  const wadah = $('#daftar-entri');
  wadah.innerHTML = '';
  let lolos = 0;
  for (const e of S.entri) {
    const r = hitungSKD(e);
    if (r.nilai >= 80) lolos++;
    const kartu = document.createElement('button');
    kartu.type = 'button';
    kartu.className = 'kartu-entri';
    kartu.innerHTML = `<span class="mini">▦</span>
      <span class="info"><b>${esc(e.kode)} · ${esc(e.nama_lokal) || '<i>(belum bernama)</i>'}</b>
      <small>${esc(e.perajin_nama) || 'perajin belum diisi'} · foto ${fotoAda(e.kode).length}/3</small></span>
      <span class="lencana ${r.nilai >= 80 ? 'baik' : 'kurang'}">${r.nilai}%</span>`;
    kartu.addEventListener('click', () => bukaForm(e.kode));
    wadah.append(kartu);
    const f = S.kunciFoto.has(`${e.kode}_depan`) ? await ambilFoto(e.kode, 'depan') : null;
    if (giliran !== giliranDaftar) return;
    if (f && f.thumb) {
      const img = new Image();
      img.alt = '';
      img.src = buatURL('daftar', f.thumb);
      const mini = $('.mini', kartu);
      mini.textContent = '';
      mini.append(img);
    }
  }
  $('#ringkas-jumlah').textContent = S.entri.length;
  $('#ringkas-lolos').textContent = lolos;
  $('#daftar-kosong').hidden = S.entri.length > 0;
  $('#peringatan-ekspor').hidden = !(S.entri.length && angkaLS('pencatat.ubah') > angkaLS('pencatat.ekspor'));
  $('#tombol-bagikan').hidden = !bisaBagikan();
  infoPenyimpanan();
}

async function infoPenyimpanan() {
  let teks = `${S.kunciFoto.size} foto tersimpan di HP ini.`;
  try {
    const est = await navigator.storage.estimate();
    teks += ` Terpakai ${(est.usage / 1048576).toFixed(0)} MB dari ±${(est.quota / 1073741824).toFixed(1)} GB.`;
  } catch (e) { /* tidak didukung */ }
  const t = angkaLS('pencatat.ekspor');
  if (t) teks += ` Ekspor terakhir: ${new Date(t).toLocaleString('id-ID')}.`;
  $('#info-penyimpanan').textContent = teks;
  $('#set-info').textContent = teks;
}

$('#tombol-baru').addEventListener('click', async () => {
  await muatSemua();
  const terakhir = [...S.entri].sort((a, b) => (b._dibuat || 0) - (a._dibuat || 0))[0];
  const e = {};
  KOLOM.forEach(k => { e[k] = ''; });
  Object.assign(e, {
    kode: kodeBerikut('M', S.entri.map(x => x.kode)),
    tampil_nama: 'tidak', tampil_bengkel: 'tidak', tampil_kontak: 'tidak', tampil_foto: 'tidak',
    teknik: 'ukir',          // penelitian khusus UKIR (keputusan 18 Nov 2026); bidang 4 tetap butuh alat
    pewawancara: terakhir ? terakhir.pewawancara : '',
    tanggal_wawancara: hariIni(),
    _posisi: terakhir ? (terakhir._posisi || 'berdiri') : 'berdiri',
    _dibuat: Date.now(),
  });
  if (nomor(e.kode) > 99) return pesan('Kode sudah sampai M99. Ekspor dulu data lama.');
  await simpanEntri(e);
  tandaiUbah();
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (err) { /* */ }
  bukaForm(e.kode);
});

// ---------------------------------------------------------------------
// 7. LAYAR FORMULIR (kartu entri)
// ---------------------------------------------------------------------
const form = $('#form-entri');

async function bukaForm(kode, dariRiwayat = false) {
  await muatSemua();
  const e = S.entri.find(x => x.kode === kode);
  if (!e) { tampilLayar('daftar'); return tampilDaftar(); }
  S.aktif = e;
  S.tersimpan = { ...e };          // isi terakhir yang benar-benar ada di penyimpanan
  isiForm(e);
  isiPilihanPerajin();
  $('#dl-pewawancara').innerHTML = [...new Set(S.entri.map(x => isi(x.pewawancara)).filter(Boolean))]
    .map(p => `<option value="${esc(p)}">`).join('');
  $('#form-judul').textContent = kode;
  $('#form-status').textContent = '';
  perbaruiSKD();
  tampilSlotFoto();
  if (!dariRiwayat) history.pushState({ layar: 'form', kode }, '');
  tampilLayar('form');
  window.scrollTo(0, 0);
}

function isiForm(e) {
  KOLOM.forEach(k => {
    const el = form.elements.namedItem(k);
    if (!el) return;
    el.value = el.hasAttribute('data-daftar') ? pisah(e[k]).join('\n') : (e[k] || '');
  });
  $$('[data-gabung]', form).forEach(grup => {
    const nilai = pisah(e[grup.dataset.gabung]);
    const kotak = $$('input[type=checkbox]', grup);
    kotak.forEach(cb => { cb.checked = nilai.some(v => v.toLowerCase() === cb.value); });
    $('[data-lain]', grup).value = nilai.filter(v => !kotak.some(cb => cb.value === v.toLowerCase())).join('; ');
  });
}

function bacaForm() {
  const e = { ...S.aktif };
  KOLOM.forEach(k => {
    const el = form.elements.namedItem(k);
    if (!el || k === 'kode') return;
    e[k] = el.hasAttribute('data-daftar') ? pisah(el.value).join('; ') : isi(el.value);
  });
  $$('[data-gabung]', form).forEach(grup => {
    const dipilih = $$('input[type=checkbox]:checked', grup).map(cb => cb.value);
    e[grup.dataset.gabung] = [...dipilih, ...pisah($('[data-lain]', grup).value)].join('; ');
  });
  e.kode_izin = e.kode_izin.toUpperCase();
  return e;
}

let tundaSimpan = null;
function jadwalSimpan() {
  clearTimeout(tundaSimpan);
  $('#form-status').textContent = 'menyimpan…';
  tundaSimpan = setTimeout(simpanSekarang, 500);
  perbaruiSKD();
}
async function simpanSekarang() {
  clearTimeout(tundaSimpan);
  tundaSimpan = null;
  if (!S.aktif || S.layar !== 'form') return;
  const e = bacaForm();
  const berubah = !S.tersimpan || KOLOM.some(k => isi(e[k]) !== isi(S.tersimpan[k]));
  if (berubah) {
    e._diubah = Date.now();
    await simpanEntri(e);
    S.tersimpan = { ...e };
    tandaiUbah();
  }
  S.aktif = e;
  $('#form-status').textContent = 'tersimpan ✓';
}
form.addEventListener('input', jadwalSimpan);
form.addEventListener('change', jadwalSimpan);

function perbaruiSKD() {
  if (!S.aktif) return;
  const r = hitungSKD(bacaForm());
  $('#skd-nilai').textContent = r.nilai + '%';
  $('#skd-isi').style.width = r.nilai + '%';
  $('#skd-kotak').classList.toggle('baik', r.nilai >= 80);
  $('#skd-kurang').innerHTML = r.kurang.length
    ? r.kurang.map(k => `<li><b>${k.no} ${esc(k.nama)}</b>: ${esc(k.alasan)}</li>`).join('')
    : '<li>Semua bidang wajib terisi.</li>';
}

// Isi cepat: tombol "sama", "tidak ada", "perajin tidak tahu", "hari ini"
function isiNilai(nama, nilai) {
  const el = form.elements.namedItem(nama);
  el.value = nilai;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}
form.addEventListener('click', ev => {
  const t = ev.target.closest('button');
  if (!t) return;
  if (t.dataset.isi) isiNilai(t.dataset.isi, t.dataset.nilai);
  if (t.dataset.hariIni) isiNilai(t.dataset.hariIni, hariIni());
});

// Tandai rahasia: [TP: ...] -> dibuang otomatis oleh build.py
$('#tombol-tp').addEventListener('click', () => {
  const ta = form.elements.namedItem('makna_cerita');
  const a = ta.selectionStart, b = ta.selectionEnd;
  const pilih = ta.value.slice(a, b);
  ta.value = ta.value.slice(0, a) + `[TP: ${pilih}]` + ta.value.slice(b);
  ta.focus();
  const kursor = pilih ? a + pilih.length + 6 : a + 5;
  ta.setSelectionRange(kursor, kursor);
  ta.dispatchEvent(new Event('input', { bubbles: true }));
});

$('#tombol-izin-baru').addEventListener('click', () => {
  isiNilai('kode_izin', kodeBerikut('I', S.entri.filter(x => x.kode !== S.aktif.kode).map(x => x.kode_izin)));
});

// Salin data perajin dari entri lain (1 perajin bisa punya beberapa motif)
function isiPilihanPerajin() {
  const pilihan = $('#salin-perajin');
  const sudah = new Set();
  pilihan.innerHTML = '<option value="">— pilih untuk menyalin —</option>';
  S.entri.filter(x => x.kode !== S.aktif.kode && isi(x.perajin_nama)).forEach(x => {
    const kunci = `${isi(x.perajin_nama)}|${isi(x.perajin_bengkel)}`;
    if (sudah.has(kunci)) return;
    sudah.add(kunci);
    pilihan.insertAdjacentHTML('beforeend',
      `<option value="${esc(x.kode)}">${esc(x.perajin_nama)} — ${esc(x.perajin_bengkel)} (${esc(x.kode)})</option>`);
  });
  pilihan.closest('label').hidden = sudah.size === 0;
}
$('#salin-perajin').addEventListener('change', ev => {
  const sumber = S.entri.find(x => x.kode === ev.target.value);
  ev.target.value = '';
  if (!sumber) return;
  const e = bacaForm();
  KOLOM_PERAJIN.forEach(k => { e[k] = sumber[k] || ''; });
  S.aktif = e;
  isiForm(e);
  jadwalSimpan();
  pesan(`Data perajin & izin disalin dari ${sumber.kode}. Periksa lagi ya.`);
});

$('#tombol-hapus').addEventListener('click', async () => {
  const kode = S.aktif.kode;
  if (!confirm(`Hapus ${kode} beserta 3 fotonya? Tidak bisa dibatalkan.`)) return;
  await hapusEntri(kode);
  tandaiUbah();
  S.aktif = null;
  S.layar = 'daftar';              // supaya tidak disimpan ulang saat kembali
  pesan(`${kode} dihapus`);
  history.back();
});

async function tampilSlotFoto() {
  bebaskanURL('form');
  for (const tombol of $$('.slot', form)) {
    const sudut = tombol.dataset.sudut;
    const ada = S.kunciFoto.has(`${S.aktif.kode}_${sudut}`);
    tombol.classList.toggle('ada', ada);
    const gbr = $('.gbr', tombol);
    gbr.style.backgroundImage = '';
    if (ada) {
      const f = await ambilFoto(S.aktif.kode, sudut);
      if (f && f.thumb) gbr.style.backgroundImage = `url("${buatURL('form', f.thumb)}")`;
    }
  }
}
$$('.slot-kamera', form).forEach(t => t.addEventListener('click', () => bukaKamera(t.closest('.slot').dataset.sudut)));
$$('.slot-unggah', form).forEach(t => t.addEventListener('click', () => mulaiUnggah(t.closest('.slot').dataset.sudut)));
$('#tombol-kamera').addEventListener('click', () => {
  bukaKamera(SUDUT.find(s => !S.kunciFoto.has(`${S.aktif.kode}_${s}`)) || 'depan');
});

// ---------------------------------------------------------------------
// 8. SENSOR KEMIRINGAN & ARAH HP
//    Dari sudut alpha/beta/gamma HP dihitung:
//    - u  = arah "ke atas" (gravitasi) dilihat dari HP -> untuk waterpass
//    - arah = ke mana kamera belakang menghadap (derajat) -> untuk sudut putar foto samping
// ---------------------------------------------------------------------
const sensor = {
  ada: false, u: null, arahRel: null, arahAbs: null, riwayat: [],
  sesi: Math.random().toString(36).slice(2, 10),   // arah giroskop hanya berlaku di sesi yang sama
};

function dariOrientasi(ev) {
  if (ev.beta == null || ev.gamma == null) return;
  const a = rad(ev.alpha || 0), b = rad(ev.beta), g = rad(ev.gamma);
  // Vektor "atas" dalam koordinat HP (x kanan, y atas layar, z keluar layar)
  const u = [-Math.sin(g) * Math.cos(b), Math.sin(b), Math.cos(g) * Math.cos(b)];
  if (sensor.u) {                                     // perhalus supaya tidak bergetar
    for (let i = 0; i < 3; i++) u[i] = sensor.u[i] * 0.6 + u[i] * 0.4;
    const p = Math.hypot(...u);
    for (let i = 0; i < 3; i++) u[i] /= p;
  }
  sensor.u = u;
  sensor.ada = true;
  const kini = performance.now();
  sensor.riwayat.push({ t: kini, u });
  while (sensor.riwayat.length && kini - sensor.riwayat[0].t > 700) sensor.riwayat.shift();

  if (ev.alpha != null) {
    // Arah kamera belakang (sumbu -z HP) di bidang datar
    const dx = -Math.sin(g) * Math.cos(a) - Math.cos(g) * Math.sin(b) * Math.sin(a);
    const dy = -Math.sin(g) * Math.sin(a) + Math.cos(g) * Math.sin(b) * Math.cos(a);
    const arah = deg(Math.atan2(dx, dy));
    const kunci = (ev.type === 'deviceorientationabsolute' || ev.absolute) ? 'arahAbs' : 'arahRel';
    const lama = sensor[kunci];
    sensor[kunci] = lama == null ? arah : putar180(lama + 0.25 * putar180(arah - lama));   // jarum lebih tenang
  }
}
window.addEventListener('deviceorientation', dariOrientasi);
window.addEventListener('deviceorientationabsolute', dariOrientasi);

// HP dianggap diam kalau dalam 0,5 detik terakhir geraknya < 1 derajat
function hpDiam() {
  const kini = performance.now();
  const r = sensor.riwayat.filter(x => kini - x.t <= 500);
  if (r.length < 3) return false;
  const akhir = r[r.length - 1].u;
  return r.every(x => deg(Math.acos(batas(x.u[0] * akhir[0] + x.u[1] * akhir[1] + x.u[2] * akhir[2], -1, 1))) < 1);
}

// Kalimat arah: HP harus digerakkan ke mana (bukan sekadar "miring 3°")
function arahMiring(m, t) {
  const n = v => `${Math.abs(v).toFixed(1).replace(".", ",")}°`;
  if (t.elev >= 80) {                                   // kamera menghadap ke bawah
    if (Math.abs(m.dy) >= Math.abs(m.dx))
      return m.dy > 0 ? `Turunkan sedikit sisi ATAS HP (${n(m.dy)})` : `Angkat sedikit sisi ATAS HP (${n(m.dy)})`;
    return m.dx > 0 ? `Turunkan sedikit sisi KANAN HP (${n(m.dx)})` : `Angkat sedikit sisi KANAN HP (${n(m.dx)})`;
  }
  if (Math.abs(m.dy) >= Math.abs(m.dx))
    return m.dy > 0 ? `Kamera terlalu menunduk — dongakkan sedikit (${n(m.dy)})`
      : `Kamera terlalu mendongak — tundukkan sedikit (${n(m.dy)})`;
  return m.dx < 0 ? `HP miring — putar sedikit ↺ berlawanan jarum jam (${n(m.dx)})`
    : `HP miring — putar sedikit ↻ searah jarum jam (${n(m.dx)})`;
}

// Sasaran tiap sudut foto
//  elev = sudut kamera ke bawah: 0 = kamera mendatar, 90 = kamera menghadap lurus ke bawah
function sasaran(posisi, sudut) {
  if (posisi === 'rebah') return { elev: sudut === 'samping' ? 90 - setelan.samping : 90, putar: false };
  return { elev: 0, putar: sudut === 'samping' };
}

function ukurMiring(t) {
  const u = sensor.u;
  if (!u) return null;
  const elev = deg(Math.asin(batas(u[2], -1, 1)));
  if (t.elev >= 80) {             // kamera menghadap ke bawah: cukup jarak dari tegak lurus
    const dx = deg(Math.asin(batas(u[0], -1, 1))), dy = deg(Math.asin(batas(u[1], -1, 1)));
    return { elev, dx, dy, err: Math.abs(t.elev - elev), guling: 0 };
  }
  const guling = deg(Math.atan2(u[0], u[1]));          // HP diputar seperti setir
  const dGuling = guling - 90 * Math.round(guling / 90); // tegak atau melebar sama-sama boleh
  const dy = elev - t.elev;
  return { elev, dx: dGuling, dy, err: Math.max(Math.abs(dGuling), Math.abs(dy)), guling };
}

function arahPutar() {
  const r = S.aktif && S.aktif._arahDepan;
  if (!r) return null;
  if (r.sesi === sensor.sesi && r.rel != null && sensor.arahRel != null)
    return { kini: sensor.arahRel, dasar: r.rel, jenis: 'giroskop' };
  if (r.abs != null && sensor.arahAbs != null) return { kini: sensor.arahAbs, dasar: r.abs, jenis: 'kompas' };
  return null;
}
function ukurPutar() {
  const a = arahPutar();
  if (!a) return null;
  const delta = putar180(a.kini - a.dasar);
  return { delta, err: Math.abs(Math.abs(delta) - setelan.samping), jenis: a.jenis };
}

// ---------------------------------------------------------------------
// 9. KAMERA PEMANDU
// ---------------------------------------------------------------------
const video = $('#video');
const K = { stream: null, sudut: 'depan', abaikan: false, siap: false, hitung: null, ulang: null,
  lurusTadi: false, putarTadi: false, tahan: 0,
  kunciLayar: null, tungguSensor: false, blob: null, thumb: null, info: null };

const PETUNJUK = {
  berdiri: {
    depan: 'Tripod tepat di depan ukiran, kamera setinggi tengah ukiran. Ikuti tulisan di bawah sampai titik hijau.',
    samping: '1) Pindahkan tripod ke kiri/kanan depan ukiran. 2) Hadapkan kamera ke ukiran lagi. 3) Jarum putih harus di zona hijau.',
    detail: 'Dekatkan tripod. Isi kotak kuning dengan bagian paling khas motif.',
  },
  rebah: {
    depan: 'Kamera di atas ukiran, menghadap ke bawah. Ikuti tulisan di bawah sampai titik hijau.',
    samping: 'Mundurkan kamera lalu miringkan menghadap ukiran, sampai titik hijau (sudut 45°).',
    detail: 'Dekatkan kamera dari atas. Isi kotak kuning dengan bagian paling khas motif.',
  },
};

async function bukaKamera(sudut) {
  await simpanSekarang();
  S.aktif = bacaForm();
  history.pushState({ layar: 'kamera', kode: S.aktif.kode }, '');
  tampilLayar('kamera');
  aturModeUnggah(false);
  $('#kam-posisi').value = S.aktif._posisi || 'berdiri';
  $('#kam-timer').checked = !!setelan.timer;
  pilihSudut(sudut);
  $('#kam-status').textContent = 'Menyiapkan kamera…';

  // iPhone perlu izin sensor (Android tidak)
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
    try { await DeviceOrientationEvent.requestPermission(); } catch (e) { /* */ }
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    $('#kam-status').textContent = 'Kamera hanya bisa dibuka dari alamat https:// (GitHub Pages).';
    return;
  }
  try {
    K.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } },
    });
  } catch (err) {
    $('#kam-status').textContent = `Kamera tidak bisa dibuka (${err.name}). Izinkan kamera di pengaturan Chrome.`;
    return;
  }
  if (S.layar !== 'kamera') { hentikanKamera(); return; }   // pengguna sudah keluar
  video.srcObject = K.stream;
  try { await video.play(); } catch (e) { /* */ }
  kunciLayarNyala();
  K.tungguSensor = true;
  setTimeout(() => { K.tungguSensor = false; }, 2500);
  clearInterval(K.ulang);
  K.ulang = setInterval(perbaruiPanduan, 100);
  aturBingkai();
}

function hentikanKamera() {
  clearInterval(K.ulang);
  batalHitung();
  if (K.stream) K.stream.getTracks().forEach(t => t.stop());
  K.stream = null;
  video.srcObject = null;
  if (K.kunciLayar) K.kunciLayar.release().catch(() => {});
  K.kunciLayar = null;
  $('#pratinjau').hidden = true;
  bebaskanURL('prat');
  tutupPenyunting();
  aturModeUnggah(false);
}

// Mode unggah: layar kamera tanpa kamera, hanya untuk memilih foto dari galeri (mis. kiriman perajin)
function aturModeUnggah(aktif) {
  K.modeUnggah = aktif;
  $('#layar-kamera').classList.toggle('mode-unggah', aktif);
}
function pilihFotoGaleri() {
  $('#pilih-galeri').value = '';
  $('#pilih-galeri').click();
}
function mulaiUnggah(sudut) {          // dari tombol 🖼 Unggah di kartu entri
  G.unggahSudut = sudut;
  pilihFotoGaleri();                   // harus langsung (masih dalam ketukan jari), baru pindah layar sesudah foto dipilih
}
async function masukModeUnggah(sudut) {
  await simpanSekarang();
  S.aktif = bacaForm();
  history.pushState({ layar: 'kamera', kode: S.aktif.kode }, '');
  tampilLayar('kamera');
  aturModeUnggah(true);
  pilihSudut(sudut);
}
$('#unggah-pilih').addEventListener('click', () => { G.unggahSudut = null; pilihFotoGaleri(); });

async function kunciLayarNyala() {      // layar tidak mati selama memotret
  try { if (navigator.wakeLock) K.kunciLayar = await navigator.wakeLock.request('screen'); } catch (e) { /* */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && S.layar === 'kamera' && K.stream) kunciLayarNyala();
});

function pilihSudut(sudut) {
  K.sudut = sudut;
  K.abaikan = false;
  K.lurusTadi = K.putarTadi = false;
  batalHitung();
  $('#tombol-abaikan').classList.remove('aktif');
  $$('.tab-sudut button').forEach(b => {
    b.classList.toggle('aktif', b.dataset.tab === sudut);
    b.classList.toggle('ada', S.kunciFoto.has(`${S.aktif.kode}_${b.dataset.tab}`));
  });
  $('#kam-judul').textContent = `${S.aktif.kode} · ${NAMA_SUDUT[sudut]}`;
  $('#unggah-judul').textContent = `Foto ${NAMA_SUDUT[sudut]}`;
  $('#bingkai').classList.toggle('detail', sudut === 'detail');
  const posisi = S.aktif._posisi || 'berdiri';
  $('#kam-petunjuk').textContent = PETUNJUK[posisi][sudut];
  const t = sasaran(posisi, sudut);
  $('#putaran').hidden = !t.putar;
  if (t.putar) {
    const lebar = setelan.tolPutar / 180 * 100 * 2;          // zona hijau = ±toleransi
    const posKanan = (90 + setelan.samping) / 180 * 100, posKiri = (90 - setelan.samping) / 180 * 100;
    Object.assign($('#zona-kanan').style, { left: `${posKanan - lebar / 2}%`, width: `${lebar}%` });
    Object.assign($('#zona-kiri').style, { left: `${posKiri - lebar / 2}%`, width: `${lebar}%` });
  }
  $('#waterpass .sasaran').style.cssText =
    `width:${setelan.tolMiring * 20}px;height:${setelan.tolMiring * 20}px;margin:${-setelan.tolMiring * 10}px 0 0 ${-setelan.tolMiring * 10}px`;
}
$$('.tab-sudut button').forEach(b => b.addEventListener('click', () => pilihSudut(b.dataset.tab)));

$('#kam-posisi').addEventListener('change', async ev => {
  S.aktif._posisi = ev.target.value;
  await simpanEntri(S.aktif);
  pilihSudut(K.sudut);
});
$('#kam-timer').addEventListener('change', ev => { setelan.timer = ev.target.checked; simpanSetelan(); });
$('#tombol-abaikan').addEventListener('click', () => {
  K.abaikan = !K.abaikan;
  $('#tombol-abaikan').classList.toggle('aktif', K.abaikan);
  if (K.abaikan) pesan('Sensor diabaikan untuk foto ini. Tercatat di laporan_foto.csv.');
});
$('#tombol-arah').addEventListener('click', async () => {
  if (sensor.arahRel == null && sensor.arahAbs == null) return pesan('Sensor arah tidak ada di HP ini');
  S.aktif._arahDepan = { rel: sensor.arahRel, abs: sensor.arahAbs, sesi: sensor.sesi };
  await simpanEntri(S.aktif);
  pesan('Arah depan dicatat. Sekarang geser tripod ke samping.');
});

// Video ditampilkan utuh (tidak dipotong), jadi kotak bingkai = isi foto yang tersimpan
function aturBingkai() {
  const vw = video.videoWidth, vh = video.videoHeight;
  const L = $('#layar-kamera').getBoundingClientRect();
  if (!vw || !vh || !L.width) return;
  const sk = Math.min(L.width / vw, L.height / vh);
  const w = vw * sk, h = vh * sk;
  Object.assign($('#bingkai').style, {
    width: `${w}px`, height: `${h}px`, left: `${(L.width - w) / 2}px`, top: `${(L.height - h) / 2}px`,
  });
}
video.addEventListener('loadedmetadata', aturBingkai);
video.addEventListener('resize', aturBingkai);
window.addEventListener('resize', aturBingkai);

// Dipanggil 10x per detik: perbarui waterpass, jarum putar, dan status tombol
function perbaruiPanduan() {
  if (!S.aktif || !$('#pratinjau').hidden || !$('#penyunting').hidden) return;
  const posisi = S.aktif._posisi || 'berdiri';
  const t = sasaran(posisi, K.sudut);
  const wp = $('#waterpass');
  const status = $('#kam-status');
  let siap = false, teks;

  const m = sensor.ada ? ukurMiring(t) : null;
  if (m) {
    const sk = 10;                                      // 1 derajat = 10 piksel
    const x = batas(-m.dx * sk, -63, 63), y = batas(m.dy * sk, -63, 63);
    $('#gelembung').style.transform = `translate(${x}px, ${y}px)`;
  }
  wp.classList.toggle('mati', !m || K.abaikan);

  if (K.abaikan) {
    siap = true;
    teks = 'Sensor diabaikan — luruskan dengan mata';
  } else if (!m) {
    siap = !K.tungguSensor;
    teks = K.tungguSensor ? 'Menunggu sensor kemiringan…' : 'Sensor kemiringan tidak terdeteksi — foto tetap bisa diambil';
  } else {
    // Ambang "lengket" supaya tidak berkedip: masuk di (batas − 0,7°), keluar baru di batas.
    // Jadi angka yang tercatat di laporan_foto.csv tetap selalu ≤ batas.
    const lurus = m.err <= setelan.tolMiring - (K.lurusTadi ? 0 : 0.7);
    K.lurusTadi = lurus;
    wp.classList.toggle('lurus', lurus);
    let putarOk = true, teksPutar = '';
    if (t.putar) {
      const p = ukurPutar();
      if (!p) {
        putarOk = false;
        teksPutar = 'Ambil foto DEPAN dulu (arah depan tercatat otomatis), atau hadapkan lurus ke ukiran lalu tekan "Atur arah depan".';
        $('#putar-teks').textContent = 'arah depan belum ada';
        $('#jarum').style.left = '50%';
      } else {
        putarOk = p.err <= setelan.tolPutar - (K.putarTadi ? 0 : 1.5);
        K.putarTadi = putarOk;
        $('#jarum').style.left = `${(batas(p.delta, -90, 90) + 90) / 180 * 100}%`;
        $('#putar-teks').textContent = `${Math.abs(p.delta).toFixed(0)}° / ${setelan.samping}°` + (p.jenis === 'kompas' ? ' (kompas)' : '');
        if (!putarOk) teksPutar = Math.abs(p.delta) < setelan.samping
          ? `Geser tripod lebih ke samping (kurang ${(setelan.samping - Math.abs(p.delta)).toFixed(0)}°)`
          : `Kebablasan — geser tripod kembali sedikit (${(Math.abs(p.delta) - setelan.samping).toFixed(0)}°)`;
      }
    }
    // HP diam TIDAK disyaratkan di sini: dicek otomatis sesudah tombol ditekan (lihat mulaiJepret)
    siap = lurus && putarOk;
    if (!lurus) teks = arahMiring(m, t);
    else if (!putarOk) teks = teksPutar;
    else teks = '✓ Posisi pas. Tekan tombol jepret';

    // HP dimiringkan melebar tapi layar tidak ikut berputar -> foto akan miring 90°
    if (t.elev < 80 && Math.abs(Math.abs(m.guling) - 90) < 30 && innerHeight > innerWidth) {
      teks = 'HP melebar tapi layar tidak berputar: nyalakan "Putar otomatis" di HP';
      siap = false;
    }
  }
  if (siap && !K.siap && navigator.vibrate) navigator.vibrate(30);   // getar pendek: "sudah pas"
  K.siap = siap;
  if (K.tahan && siap) teks = 'Tahan… menunggu HP diam';
  status.textContent = teks;
  status.className = siap ? 'siap' : 'belum';
  $('#tombol-jepret').classList.toggle('siap', siap);
}

// Jepret: dengan timer 2 detik supaya HP tidak goyang karena tersentuh jari
function mulaiJepret() {
  if (!K.stream || !$('#pratinjau').hidden || !$('#penyunting').hidden) return;
  if (K.hitung) { batalHitung(); return pesan('Timer dibatalkan'); }
  if (!K.siap) return pesan($('#kam-status').textContent);
  // Urutan: (timer 2 dtk) -> tunggu HP diam (maks. 4 dtk) -> jepret.
  // Batal hanya kalau posisi benar-benar keluar zona (ambang lengket), bukan karena getaran kecil.
  let sisa = setelan.timer ? 20 : 0;
  const el = $('#hitung-mundur');
  el.hidden = !sisa;
  el.textContent = '2';
  $('#tombol-jepret').classList.add('hitung');
  K.hitung = setInterval(() => {
    if (!K.siap) { batalHitung(); return pesan('Posisi bergeser — atur lagi lalu tekan jepret'); }
    if (sisa > 0) {
      sisa--;
      el.textContent = String(Math.ceil(sisa / 10));
      if (sisa > 0) return;
      el.hidden = true;
    }
    const pakaiSensor = sensor.ada && !K.abaikan;
    if (!pakaiSensor || hpDiam()) { batalHitung(); jepret(); return; }
    K.tahan++;
    if (K.tahan > 40) { batalHitung(); pesan('HP masih bergoyang — jangan sentuh HP, pakai timer'); }
  }, 100);
}
function batalHitung() {
  clearInterval(K.hitung);
  K.hitung = null;
  K.tahan = 0;
  $('#hitung-mundur').hidden = true;
  $('#tombol-jepret').classList.remove('hitung');
}
$('#tombol-jepret').addEventListener('click', mulaiJepret);
document.addEventListener('keydown', ev => {      // tombol remote Bluetooth / Enter / spasi
  if (S.layar !== 'kamera') return;
  if (['Enter', ' ', 'AudioVolumeUp', 'AudioVolumeDown', 'VolumeUp', 'VolumeDown'].includes(ev.key)) {
    ev.preventDefault();
    if (!$('#pratinjau').hidden || !$('#penyunting').hidden) return;
    mulaiJepret();
  }
});

async function jepret() {
  const w = video.videoWidth, h = video.videoHeight;
  if (!w) return pesan('Kamera belum siap');
  const kanvas = document.createElement('canvas');
  kanvas.width = w;
  kanvas.height = h;
  kanvas.getContext('2d').drawImage(video, 0, 0, w, h);

  const posisi = S.aktif._posisi || 'berdiri';
  const t = sasaran(posisi, K.sudut);
  const m = (sensor.ada && !K.abaikan) ? ukurMiring(t) : null;
  const p = (t.putar && !K.abaikan) ? ukurPutar() : null;
  const mutu = cekMutu(kanvas);
  K.info = {
    kode: S.aktif.kode, sudut: K.sudut, posisi,
    elevasi: m ? +m.elev.toFixed(1) : '', target_elevasi: t.elev, miring: m ? +m.err.toFixed(1) : '',
    putar: p ? +Math.abs(p.delta).toFixed(1) : '', target_putar: t.putar ? setelan.samping : '',
    alat_putar: p ? p.jenis : '',
    sensor: K.abaikan ? 'diabaikan' : (sensor.ada ? 'ya' : 'tidak ada'),
    tajam: mutu.tajam, terang: mutu.terang, lebar: w, tinggi: h, waktu: jamSekarang(),
    batas_miring: setelan.tolMiring, batas_putar: setelan.tolPutar,
    arahRel: sensor.arahRel, arahAbs: sensor.arahAbs, sesi: sensor.sesi,
    sumber: 'kamera', koreksi: '', waktu_file: '',
  };
  K.blob = await new Promise(ok => kanvas.toBlob(ok, 'image/jpeg', 0.92));
  K.thumb = await kecilkan(kanvas, 320);
  if (navigator.vibrate) navigator.vibrate(40);

  bebaskanURL('prat');
  $('#prat-gambar').src = buatURL('prat', K.blob);
  const cek = cekDasar(mutu);
  if (m) cek.push(['baik', `Miring ${m.err.toFixed(1)}°` + (p ? ` · putar ${Math.abs(p.delta).toFixed(0)}°` : '')]);
  else cek.push(['awas', 'Tanpa sensor — sudut tidak tercatat']);
  cek.push(['baik', `${w} × ${h} piksel`]);
  $('#prat-cek').innerHTML = cek.map(([k, s]) => `<li class="${k}">${esc(s)}</li>`).join('');
  $('#prat-pemotret-baris').hidden = true;
  $('#pratinjau').hidden = false;
}

function cekDasar(mutu) {
  const cek = [];
  cek.push(mutu.tajam < 40 ? ['awas', 'Mungkin BURAM — perbesar foto dan periksa'] : ['baik', 'Ketajaman cukup']);
  if (mutu.terang < 60) cek.push(['awas', 'Terlalu GELAP — tambah cahaya (jangan pakai lampu kilat)']);
  else if (mutu.terang > 210) cek.push(['awas', 'Terlalu TERANG — hindari sinar matahari langsung']);
  else cek.push(['baik', 'Terang cukup']);
  return cek;
}

function kecilkan(sumber, sisi) {
  const sk = sisi / Math.max(sumber.width, sumber.height);
  const c = document.createElement('canvas');
  c.width = Math.round(sumber.width * sk);
  c.height = Math.round(sumber.height * sk);
  c.getContext('2d').drawImage(sumber, 0, 0, c.width, c.height);
  return new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.8));
}

// Perkiraan mutu: terang = rerata kecerahan (0–255); tajam = variasi tepi (Laplacian)
function cekMutu(sumber) {
  const sk = 480 / Math.max(sumber.width, sumber.height);
  const w = Math.max(3, Math.round(sumber.width * sk)), h = Math.max(3, Math.round(sumber.height * sk));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(sumber, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data;
  const g = new Float32Array(w * h);
  let jumlah = 0;
  for (let i = 0; i < w * h; i++) {
    g[i] = 0.299 * d[4 * i] + 0.587 * d[4 * i + 1] + 0.114 * d[4 * i + 2];
    jumlah += g[i];
  }
  let s = 0, s2 = 0, n = 0;
  for (let yy = 1; yy < h - 1; yy++) {
    for (let xx = 1; xx < w - 1; xx++) {
      const i = yy * w + xx;
      const lap = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
      s += lap; s2 += lap * lap; n++;
    }
  }
  return { terang: Math.round(jumlah / (w * h)), tajam: Math.round(s2 / n - (s / n) ** 2) };
}

$('#prat-ulang').addEventListener('click', () => {
  $('#pratinjau').hidden = true;
  K.blob = K.thumb = K.info = null;
  bebaskanURL('prat');
  if (K.modeUnggah) { G.unggahSudut = null; pilihFotoGaleri(); }
});
$('#prat-simpan').addEventListener('click', async () => {
  if (!K.blob || !K.info) return;
  const kode = S.aktif.kode, sudut = K.sudut;
  if (K.info.sumber === 'galeri') {
    K.info.pemotret = $('#prat-pemotret').value;
    try { localStorage.setItem('pencatat.pemotret', K.info.pemotret); } catch (e) { /* */ }
  }
  await simpanFoto(kode, sudut, { blob: K.blob, thumb: K.thumb, info: K.info });
  S.kunciFoto.add(`${kode}_${sudut}`);
  if (sudut === 'depan' && K.info.sensor === 'ya') {
    S.aktif._arahDepan = { rel: K.info.arahRel, abs: K.info.arahAbs, sesi: K.info.sesi };
  }
  S.aktif._diubah = Date.now();
  await simpanEntri(S.aktif);
  tandaiUbah();
  $('#pratinjau').hidden = true;
  K.blob = K.thumb = K.info = null;
  bebaskanURL('prat');
  if (K.modeUnggah) {                  // dari tombol 🖼 Unggah: kembali ke kartu entri
    pesan(`Foto ${NAMA_SUDUT[sudut]} tersimpan ✓`);
    history.back();
    return;
  }
  const berikut = SUDUT.find(s => !S.kunciFoto.has(`${kode}_${s}`));
  if (berikut) {
    pilihSudut(berikut);
    pesan(`Tersimpan ✓  Sekarang foto ${NAMA_SUDUT[berikut]}`);
  } else {
    pesan('3 foto lengkap ✓');
    history.back();
  }
});

// ---------------------------------------------------------------------
// 9b. FOTO DARI GALERI (kiriman perajin, atau cadangan bila kamera bermasalah)
//     Sudut pengambilan TIDAK bisa diubah sesudah foto jadi. Yang bisa dibuat seragam:
//     perspektif 4 titik (depan/detail, ukiran datar), luruskan, potong 4:3 dengan ukiran
//     di tengah, ukuran sama. Selalu ditandai sumber=galeri di laporan_foto.csv.
// ---------------------------------------------------------------------
const RASIO = 4 / 3;                     // sama dengan foto besar di website ("Motif hari ini")
const KELUAR_L = 2400, KELUAR_T = 1800;  // ukuran foto hasil (build.py lalu mengecilkan ke 1600)
const LATAR = '#e9e3da';                 // warna polos untuk bagian kosong (warna garis website)
const G = { file: null, asli: null, sumber: null, kecilAsli: null, kecilSumber: null, langkah: 0, titik: null, seret: null,
  rot90: 0, lurus: 0, potong: null, perspektif: false, tata: null };
const kanvasS = $('#sunt-kanvas');

$('#tombol-galeri').addEventListener('click', () => {
  if (!S.aktif || !$('#pratinjau').hidden) return;
  G.unggahSudut = null;
  pilihFotoGaleri();                   // sudut tidak terukur -> ditandai "galeri" di laporan_foto.csv
});

$('#pilih-galeri').addEventListener('change', async ev => {
  const file = ev.target.files && ev.target.files[0];
  const dariKartu = G.unggahSudut;
  G.unggahSudut = null;
  if (!file) return;
  if (dariKartu && S.layar === 'form') await masukModeUnggah(dariKartu);
  if (S.layar !== 'kamera') return;
  batalHitung();
  try { G.asli = await bacaGambar(file); }
  catch (e) { return pesan('Foto tidak bisa dibuka. Coba foto lain (JPG/PNG).'); }
  Object.assign(G, { file, sumber: G.asli, rot90: 0, lurus: 0, perspektif: false, potong: null, seret: null });
  G.kecilAsli = G.kecilSumber = salinanKecil(G.asli);
  $('#sunt-lurus').value = 0;
  $('#sunt-lurus-angka').textContent = '0°';
  $('#penyunting').hidden = false;
  if (K.sudut === 'samping') mulaiLangkah2(); else mulaiLangkah1();   // samping: tanpa perspektif
});

// Foto dibaca dengan arah EXIF yang benar, lalu dibatasi 4000 px supaya memori HP cukup
async function bacaGambar(file) {
  let gb, url = null;
  try { gb = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch (e) {
    url = URL.createObjectURL(file);
    gb = await new Promise((ok, gagal) => { const im = new Image(); im.onload = () => ok(im); im.onerror = gagal; im.src = url; });
  }
  const w0 = gb.naturalWidth || gb.width, h0 = gb.naturalHeight || gb.height;
  const sk = Math.min(1, 4000 / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.round(w0 * sk);
  c.height = Math.round(h0 * sk);
  c.getContext('2d').drawImage(gb, 0, 0, c.width, c.height);
  if (gb.close) gb.close();
  if (url) URL.revokeObjectURL(url);
  return c;
}

// Salinan kecil hanya untuk tampilan di layar (supaya geser terasa lancar); hasil akhir tetap dari foto penuh
function salinanKecil(c) {
  const sk = Math.min(1, 1400 / Math.max(c.width, c.height));
  if (sk === 1) return c;
  const k = document.createElement('canvas');
  k.width = Math.round(c.width * sk);
  k.height = Math.round(c.height * sk);
  const x = k.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.drawImage(c, 0, 0, k.width, k.height);
  return k;
}

function tutupPenyunting() {
  $('#penyunting').hidden = true;
  Object.assign(G, { asli: null, sumber: null, kecilAsli: null, kecilSumber: null, seret: null, langkah: 0 });
  kanvasS.width = kanvasS.height = 1;            // bebaskan memori
}

function judulSunting(teks) {
  $('#sunt-judul').textContent = `${S.aktif.kode} · ${NAMA_SUDUT[K.sudut]} (galeri) — ${teks}`;
}

function mulaiLangkah1() {
  G.langkah = 1;
  const w = G.asli.width, h = G.asli.height;
  G.titik = [[0.15 * w, 0.15 * h], [0.85 * w, 0.15 * h], [0.85 * w, 0.85 * h], [0.15 * w, 0.85 * h]];
  judulSunting('Langkah 1/2: Perspektif');
  $('#sunt-petunjuk').textContent = 'Geser titik 1–4 ke sudut ukiran: 1 kiri-atas, 2 kanan-atas, 3 kanan-bawah, ' +
    '4 kiri-bawah. Cocok untuk ukiran datar (panel/relief). Kalau tidak perlu, tekan Lewati.';
  $('#sunt-alat').hidden = true;
  $('#sunt-lewati').hidden = false;
  $('#sunt-lanjut').textContent = 'Terapkan';
  gambarSunting();
}

function mulaiLangkah2(potong) {
  G.langkah = 2;
  judulSunting(K.sudut === 'samping' ? 'Luruskan & potong' : 'Langkah 2/2: Luruskan & potong');
  $('#sunt-alat').hidden = false;
  $('#sunt-lewati').hidden = true;
  $('#sunt-lanjut').textContent = 'Selesai';
  G.potong = potong || potongAwal();
  gambarSunting();
}

// Ukuran foto sesudah diputar (kotak luar), dalam piksel foto
function ukuranPutar() {
  const a = rad(G.rot90 * 90 + G.lurus), w = G.sumber.width, h = G.sumber.height;
  const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  return { a, BW: w * c + h * s, BH: w * s + h * c };
}
function potongAwal() {                           // kotak 4:3 terbesar di tengah foto
  const { BW, BH } = ukuranPutar();
  return { cx: 0, cy: 0, w: Math.min(BW, BH * RASIO) };
}
function aturPotong(p) {                          // jaga kotak potong dalam batas wajar
  const { BW, BH } = ukuranPutar();
  p.w = batas(p.w, 0.08 * Math.min(BW, BH), 2 * Math.max(BW, BH * RASIO));
  p.cx = batas(p.cx, -BW / 2, BW / 2);
  p.cy = batas(p.cy, -BH / 2, BH / 2);
  return p;
}
// Apakah kotak potong keluar dari foto (bagian itu nanti diisi warna polos)?
function adaKosong() {
  const { a } = ukuranPutar();
  const { cx, cy, w } = G.potong, h = w / RASIO;
  const sw = G.sumber.width / 2 + 1, sh = G.sumber.height / 2 + 1;
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].some(([i, j]) => {
    const fx = cx + i * w / 2, fy = cy + j * h / 2;
    const x = fx * Math.cos(a) + fy * Math.sin(a), y = -fx * Math.sin(a) + fy * Math.cos(a);
    return Math.abs(x) > sw || Math.abs(y) > sh;
  });
}

function siapkanKanvas() {
  const r = kanvasS.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  kanvasS.width = Math.round(r.width * dpr);
  kanvasS.height = Math.round(r.height * dpr);
  const x = kanvasS.getContext('2d');
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  x.fillStyle = '#111';
  x.fillRect(0, 0, r.width, r.height);
  x.imageSmoothingQuality = 'high';
  return { x, W: r.width, H: r.height };
}

function gambarSunting() {
  if ($('#penyunting').hidden || !G.sumber) return;
  const { x, W, H } = siapkanKanvas();
  if (G.langkah === 1) gambarLangkah1(x, W, H);
  else gambarLangkah2(x, W, H);
}

function gambarLangkah1(x, W, H) {
  const w = G.asli.width, h = G.asli.height;
  const s = Math.min((W - 28) / w, (H - 28) / h), ox = (W - w * s) / 2, oy = (H - h * s) / 2;
  G.tata = { s, ox, oy };
  x.drawImage(G.kecilAsli, ox, oy, w * s, h * s);
  const L = G.titik.map(([u, v]) => [ox + u * s, oy + v * s]);
  x.beginPath();
  L.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py)));
  x.closePath();
  x.fillStyle = 'rgba(244,180,0,.15)';
  x.fill();
  x.lineWidth = 2;
  x.strokeStyle = '#f4b400';
  x.stroke();
  L.forEach(([px, py], i) => {
    x.beginPath();
    x.arc(px, py, 13, 0, 2 * Math.PI);
    x.fillStyle = 'rgba(244,180,0,.9)';
    x.fill();
    x.strokeStyle = '#000';
    x.stroke();
    x.fillStyle = '#000';
    x.font = 'bold 14px system-ui, sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(String(i + 1), px, py + 1);
  });
  // Kaca pembesar saat titik digeser (jari menutupi titik)
  if (G.seret && G.seret.jenis === 'titik') {
    const [u, v] = G.titik[G.seret.i], [px, py] = L[G.seret.i];
    const r = 58, z = 3;
    const lx = px < W / 2 ? W - r - 8 : r + 8, ly = r + 8;
    x.save();
    x.beginPath();
    x.arc(lx, ly, r, 0, 2 * Math.PI);
    x.clip();
    x.fillStyle = '#111';
    x.fillRect(lx - r, ly - r, 2 * r, 2 * r);
    const sisi = 2 * r / (s * z);
    x.drawImage(G.asli, u - sisi / 2, v - sisi / 2, sisi, sisi, lx - r, ly - r, 2 * r, 2 * r);
    x.restore();
    x.strokeStyle = '#fff';
    x.lineWidth = 2;
    x.beginPath();
    x.arc(lx, ly, r, 0, 2 * Math.PI);
    x.moveTo(lx - 12, ly); x.lineTo(lx + 12, ly);
    x.moveTo(lx, ly - 12); x.lineTo(lx, ly + 12);
    x.stroke();
  }
}

function gambarLangkah2(x, W, H) {
  const { a, BW, BH } = ukuranPutar();
  const p = G.potong, ph = p.w / RASIO;
  let s;
  if (G.seret) s = G.seret.s;                      // skala dibekukan selama digeser (tidak melompat)
  else {
    const VW = Math.max(BW, 2 * Math.abs(p.cx) + p.w), VH = Math.max(BH, 2 * Math.abs(p.cy) + ph);
    s = Math.min((W - 20) / VW, (H - 20) / VH);
  }
  G.tata = { s, W, H };
  const rx = W / 2 + s * (p.cx - p.w / 2), ry = H / 2 + s * (p.cy - ph / 2), rw = s * p.w, rh = s * ph;
  x.fillStyle = LATAR;
  x.fillRect(rx, ry, rw, rh);
  x.save();
  x.translate(W / 2, H / 2);
  x.scale(s, s);
  x.rotate(a);
  x.drawImage(G.kecilSumber, -G.sumber.width / 2, -G.sumber.height / 2, G.sumber.width, G.sumber.height);
  x.restore();
  // gelapkan bagian yang terbuang
  x.beginPath();
  x.rect(0, 0, W, H);
  x.rect(rx, ry, rw, rh);
  x.fillStyle = 'rgba(0,0,0,.6)';
  x.fill('evenodd');
  // garis sepertiga
  x.strokeStyle = 'rgba(255,255,255,.35)';
  x.lineWidth = 1;
  x.beginPath();
  for (const f of [1 / 3, 2 / 3]) {
    x.moveTo(rx + rw * f, ry); x.lineTo(rx + rw * f, ry + rh);
    x.moveTo(rx, ry + rh * f); x.lineTo(rx + rw, ry + rh * f);
  }
  x.stroke();
  // kotak persegi = bagian yang tampil di kartu motif website
  x.setLineDash([6, 5]);
  x.strokeStyle = '#f4b400';
  x.lineWidth = 2;
  x.strokeRect(rx + (rw - rh) / 2, ry, rh, rh);
  x.setLineDash([]);
  x.fillStyle = '#f4b400';
  x.font = '12px system-ui, sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'top';
  x.fillText('tampil di kartu', rx + rw / 2, ry + 4);
  // bingkai & pegangan sudut
  x.strokeStyle = '#fff';
  x.lineWidth = 2;
  x.strokeRect(rx, ry, rw, rh);
  x.fillStyle = '#fff';
  [[rx, ry], [rx + rw, ry], [rx + rw, ry + rh], [rx, ry + rh]].forEach(([px, py]) => x.fillRect(px - 8, py - 8, 16, 16));

  $('#sunt-petunjuk').textContent = 'Geser kotak putih supaya ukiran di tengah. Tarik pojok kotak untuk ' +
    'memperbesar/memperkecil. Ukiran sebaiknya utuh di kotak kuning (tampil di kartu motif).' +
    (adaKosong() ? ' ⚠ Ada bagian kosong — akan diisi warna polos.' : '');
}

// Sentuhan: geser titik (langkah 1) atau geser/ubah ukuran kotak (langkah 2)
function posisiSentuh(ev) {
  const r = kanvasS.getBoundingClientRect();
  return [ev.clientX - r.left, ev.clientY - r.top];
}
kanvasS.addEventListener('pointerdown', ev => {
  if (!G.sumber || !G.tata) return;
  const [px, py] = posisiSentuh(ev);
  if (G.langkah === 1) {
    const { s, ox, oy } = G.tata;
    let terdekat = -1, jarak = 64;
    G.titik.forEach(([u, v], i) => {
      const d = Math.hypot(ox + u * s - px, oy + v * s - py);
      if (d < jarak) { jarak = d; terdekat = i; }
    });
    if (terdekat < 0) return;
    const [u, v] = G.titik[terdekat];
    G.seret = { jenis: 'titik', i: terdekat, dx: ox + u * s - px, dy: oy + v * s - py };
  } else {
    const { s, W, H } = G.tata, p = G.potong, ph = p.w / RASIO;
    const rx = W / 2 + s * (p.cx - p.w / 2), ry = H / 2 + s * (p.cy - ph / 2);
    const pojok = [[rx, ry], [rx + s * p.w, ry], [rx + s * p.w, ry + s * ph], [rx, ry + s * ph]];
    const dekatPojok = pojok.some(([qx, qy]) => Math.hypot(qx - px, qy - py) < 36);
    G.seret = { jenis: dekatPojok ? 'ukur' : 'geser', s, px, py, cx: p.cx, cy: p.cy };
  }
  try { kanvasS.setPointerCapture(ev.pointerId); } catch (e) { /* abaikan */ }
  gambarSunting();
});
kanvasS.addEventListener('pointermove', ev => {
  if (!G.seret) return;
  const [px, py] = posisiSentuh(ev);
  if (G.seret.jenis === 'titik') {
    const { s, ox, oy } = G.tata;
    G.titik[G.seret.i] = [
      batas((px + G.seret.dx - ox) / s, 0, G.asli.width),
      batas((py + G.seret.dy - oy) / s, 0, G.asli.height),
    ];
  } else if (G.seret.jenis === 'geser') {
    const { s } = G.seret;
    G.potong.cx = G.seret.cx + (px - G.seret.px) / s;
    G.potong.cy = G.seret.cy + (py - G.seret.py) / s;
    aturPotong(G.potong);
  } else {
    const { s } = G.seret, { W, H } = G.tata;
    const fx = (px - W / 2) / s, fy = (py - H / 2) / s;
    G.potong.w = 2 * Math.max(Math.abs(fx - G.potong.cx), Math.abs(fy - G.potong.cy) * RASIO);
    aturPotong(G.potong);
  }
  gambarSunting();
});
['pointerup', 'pointercancel'].forEach(n => kanvasS.addEventListener(n, () => {
  if (!G.seret) return;
  G.seret = null;
  gambarSunting();
}));
window.addEventListener('resize', () => gambarSunting());

$('#sunt-putar90').addEventListener('click', () => {
  G.rot90 = (G.rot90 + 1) % 4;
  G.potong = potongAwal();
  gambarSunting();
});
$('#sunt-lurus').addEventListener('input', ev => {
  G.lurus = parseFloat(ev.target.value) || 0;
  $('#sunt-lurus-angka').textContent = `${String(G.lurus).replace('.', ',')}°`;
  if (G.potong) aturPotong(G.potong);
  gambarSunting();
});
$('#sunt-batal').addEventListener('click', tutupPenyunting);
$('#sunt-lewati').addEventListener('click', () => mulaiLangkah2());
$('#sunt-lanjut').addEventListener('click', async () => {
  const tombol = $('#sunt-lanjut');
  if (tombol.disabled) return;
  tombol.disabled = true;
  try {
    if (G.langkah === 1) await terapkanPerspektif();
    else if (G.langkah === 2) await selesaiGaleri();
  } finally { tombol.disabled = false; }
});

// --- Perspektif: 4 titik sudut ukiran -> persegi panjang lurus (homografi) ---
function selesaikan(A, b) {                        // eliminasi Gauss (8 persamaan, 8 bilangan)
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-10) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}
function homografi(dari, ke) {                     // H: titik "dari" -> titik "ke"
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = dari[i], [u, v] = ke[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  const h = selesaikan(A, b);
  return h ? [...h, 1] : null;
}
function segiEmpatSah(t) {                         // 4 titik harus membentuk segi empat cembung
  const tanda = t.map((p, i) => {
    const q = t[(i + 1) % 4], r = t[(i + 2) % 4];
    return Math.sign((q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]));
  });
  return tanda.every(x => x > 0) || tanda.every(x => x < 0);
}

async function terapkanPerspektif() {
  const t = G.titik;
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  let rw = (d(t[0], t[1]) + d(t[3], t[2])) / 2, rh = (d(t[0], t[3]) + d(t[1], t[2])) / 2;
  if (!segiEmpatSah(t) || rw < 40 || rh < 40)
    return pesan('Titik belum benar. Urutan: 1 kiri-atas, 2 kanan-atas, 3 kanan-bawah, 4 kiri-bawah.');
  $('#sunt-petunjuk').textContent = 'Memproses…';
  await new Promise(ok => setTimeout(ok, 30));

  // Kanvas hasil: cukup besar untuk kotak 4:3 di sekeliling ukiran + ruang geser
  let bingkaiL = Math.max(rw * 1.15, rh * 1.15 * RASIO);
  let OW = bingkaiL * 1.1, OH = bingkaiL / RASIO * 1.1;
  const sk = Math.min(1, 3200 / Math.max(OW, OH));
  rw *= sk; rh *= sk; OW = Math.round(OW * sk); OH = Math.round(OH * sk); bingkaiL *= sk;
  const x0 = (OW - rw) / 2, y0 = (OH - rh) / 2;
  const H = homografi([[x0, y0], [x0 + rw, y0], [x0 + rw, y0 + rh], [x0, y0 + rh]], t);
  if (!H) return pesan('Perspektif gagal dihitung. Atur ulang titik.');

  const sw = G.asli.width, sh = G.asli.height;
  const asal = G.asli.getContext('2d').getImageData(0, 0, sw, sh).data;
  const hasil = document.createElement('canvas');
  hasil.width = OW;
  hasil.height = OH;
  const xh = hasil.getContext('2d');
  const gbr = xh.createImageData(OW, OH), o = gbr.data;
  const lr = parseInt(LATAR.slice(1, 3), 16), lg = parseInt(LATAR.slice(3, 5), 16), lb = parseInt(LATAR.slice(5, 7), 16);
  for (let y = 0; y < OH; y++) {
    for (let x = 0; x < OW; x++) {
      const k = 4 * (y * OW + x);
      const den = H[6] * x + H[7] * y + 1;
      const u = (H[0] * x + H[1] * y + H[2]) / den, v = (H[3] * x + H[4] * y + H[5]) / den;
      if (u < 0 || v < 0 || u > sw - 1.001 || v > sh - 1.001) {
        o[k] = lr; o[k + 1] = lg; o[k + 2] = lb; o[k + 3] = 255;
        continue;
      }
      const ux = u | 0, vy = v | 0, fx = u - ux, fy = v - vy;    // bilinear
      const a = 4 * (vy * sw + ux), b = a + 4, c = a + 4 * sw, e = c + 4;
      for (let ch = 0; ch < 3; ch++) {
        o[k + ch] = (asal[a + ch] * (1 - fx) + asal[b + ch] * fx) * (1 - fy) + (asal[c + ch] * (1 - fx) + asal[e + ch] * fx) * fy;
      }
      o[k + 3] = 255;
    }
  }
  xh.putImageData(gbr, 0, 0);
  G.sumber = hasil;
  G.kecilSumber = salinanKecil(hasil);
  G.perspektif = true;
  G.rot90 = 0;
  G.lurus = 0;
  $('#sunt-lurus').value = 0;
  $('#sunt-lurus-angka').textContent = '0°';
  mulaiLangkah2(aturPotong({ cx: 0, cy: 0, w: bingkaiL }));   // ukiran langsung di tengah kotak
}

// --- Hasil akhir: 2400 × 1800 (4:3) -> layar periksa yang sama dengan foto kamera ---
async function selesaiGaleri() {
  const { a } = ukuranPutar();
  const p = G.potong, kosong = adaKosong();
  const c = document.createElement('canvas');
  c.width = KELUAR_L;
  c.height = KELUAR_T;
  const x = c.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.fillStyle = LATAR;
  x.fillRect(0, 0, KELUAR_L, KELUAR_T);
  x.translate(KELUAR_L / 2, KELUAR_T / 2);
  x.scale(KELUAR_L / p.w, KELUAR_L / p.w);
  x.translate(-p.cx, -p.cy);
  x.rotate(a);
  x.drawImage(G.sumber, -G.sumber.width / 2, -G.sumber.height / 2);

  const posisi = S.aktif._posisi || 'berdiri';
  const t = sasaran(posisi, K.sudut);
  const mutu = cekMutu(c);
  const koreksi = [G.perspektif && 'perspektif 4 titik', G.rot90 && `putar ${G.rot90 * 90}°`,
    G.lurus && `luruskan ${G.lurus}°`, 'potong 4:3', kosong && 'ada tepi warna polos'].filter(Boolean).join('; ');
  const tf = G.file && G.file.lastModified ? new Date(G.file.lastModified) : null;
  K.info = {
    kode: S.aktif.kode, sudut: K.sudut, posisi,
    elevasi: '', target_elevasi: t.elev, miring: '', putar: '', target_putar: t.putar ? setelan.samping : '',
    alat_putar: '', sensor: 'galeri',
    tajam: mutu.tajam, terang: mutu.terang, lebar: KELUAR_L, tinggi: KELUAR_T, waktu: jamSekarang(),
    batas_miring: setelan.tolMiring, batas_putar: setelan.tolPutar,
    sumber: 'galeri', koreksi,
    waktu_file: tf ? `${tf.getFullYear()}-${dua(tf.getMonth() + 1)}-${dua(tf.getDate())} ${dua(tf.getHours())}:${dua(tf.getMinutes())}` : '',
  };
  K.blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.92));
  K.thumb = await kecilkan(c, 320);
  tutupPenyunting();

  bebaskanURL('prat');
  $('#prat-gambar').src = buatURL('prat', K.blob);
  const cek = cekDasar(mutu);
  cek.push(['awas', 'Foto dari galeri — sudut tidak terukur']);
  cek.push(['baik', `Dirapikan: ${koreksi}`]);
  cek.push(['baik', `${KELUAR_L} × ${KELUAR_T} piksel (4:3)`]);
  $('#prat-cek').innerHTML = cek.map(([k, s]) => `<li class="${k}">${esc(s)}</li>`).join('');
  let pemotret = 'perajin';
  try { pemotret = localStorage.getItem('pencatat.pemotret') || 'perajin'; } catch (e) { /* */ }
  $('#prat-pemotret').value = pemotret;
  $('#prat-pemotret-baris').hidden = false;
  $('#pratinjau').hidden = false;
}

// ---------------------------------------------------------------------
// 10. EKSPOR ZIP  (entri_motif.csv + laporan_foto.csv + foto_asli/*.jpg)
// ---------------------------------------------------------------------
const sel = v => {                             // 1 sel CSV
  v = isi(v).replace(/\s*\r?\n\s*/g, ' ');     // baris baru -> spasi (build.py membaca per baris)
  return /[",;\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
};
const barisCSV = nilai => nilai.map(sel).join(',');
const teksKeBlob = t => new Blob(['﻿' + t], { type: 'text/csv' });   // UTF-8 + BOM (Excel)

async function buatBerkasEkspor() {
  await muatSemua();
  const baris = [barisCSV(KOLOM)];
  S.entri.forEach(e => {
    baris.push(barisCSV(KOLOM.map(k => (k === 'contoh' ? '' : e[k]))));
  });
  const kolomFoto = ['kode', 'sudut', 'posisi_ukiran', 'elevasi_derajat', 'target_elevasi', 'miring_derajat',
    'batas_miring', 'putar_derajat', 'target_putar', 'batas_putar', 'alat_putar', 'sensor', 'tajam', 'terang',
    'lebar_px', 'tinggi_px', 'waktu', 'sumber', 'koreksi', 'waktu_file', 'pemotret'];
  const barisFoto = [barisCSV(kolomFoto)];
  const berkas = [];
  const kunci = [...S.kunciFoto].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  for (const k of kunci) {
    const [kode, sudut] = k.split('_');
    if (!S.entri.some(e => e.kode === kode)) continue;
    const f = await ambilFoto(kode, sudut);
    if (!f || !f.blob) continue;
    berkas.push({ nama: `foto_asli/${k}.jpg`, blob: f.blob });
    const i = f.info || {};
    barisFoto.push(barisCSV([kode, sudut, i.posisi, i.elevasi, i.target_elevasi, i.miring, i.batas_miring,
      i.putar, i.target_putar, i.batas_putar, i.alat_putar, i.sensor, i.tajam, i.terang, i.lebar, i.tinggi, i.waktu,
      i.sumber || 'kamera', i.koreksi, i.waktu_file,
      i.pemotret || (i.sumber === 'galeri' ? '' : 'peneliti')]));
  }
  const bacaSaya = [
    'CARA MEMAKAI ZIP INI (di laptop proyek)',
    'JANGAN salin menimpa file di folder data/: nomor motif di HP bisa berbeda dengan di laptop.',
    '1. Simpan ZIP ini di folder Downloads laptop (tidak perlu diekstrak).',
    '2. Di folder proyek, jalankan:  python masukkan_zip_pencatat.py --coba   (lihat dulu apa yang berubah)',
    '3. Kalau sudah benar, jalankan: python masukkan_zip_pencatat.py',
    '',
    'Isi laporan_foto.csv:',
    '   sumber   : kamera = sudut terukur sensor; galeri = foto dari galeri/kiriman, sudut TIDAK terukur (lihat kolom koreksi).',
    '   pemotret : peneliti / perajin / lainnya.',
    '',
    'PENTING: jangan buka lalu Save entri_motif.csv di Excel kalau tidak perlu',
    '(Excel bisa menghapus angka 0 di depan nomor HP).',
  ].join('\r\n');
  return [
    { nama: 'entri_motif.csv', blob: teksKeBlob(baris.join('\r\n') + '\r\n') },
    { nama: 'laporan_foto.csv', blob: teksKeBlob(barisFoto.join('\r\n') + '\r\n') },
    { nama: 'BACA_SAYA.txt', blob: new Blob([bacaSaya], { type: 'text/plain' }) },
    ...berkas,
  ];
}

// --- penulis ZIP sederhana (tanpa kompresi; JPEG memang sudah terkompresi) ---
const TABEL_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(b) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < b.length; i++) c = TABEL_CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
async function buatZip(berkas) {
  const bagian = [], pusat = [];
  const enc = new TextEncoder();
  const d = new Date();
  const jamDos = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const tglDos = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  let posisi = 0;
  for (const f of berkas) {
    const data = new Uint8Array(await f.blob.arrayBuffer());   // dibaca 1 per 1 supaya memori HP aman
    const crc = crc32(data), ukuran = data.length, nama = enc.encode(f.nama);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);
    h.setUint16(8, 0, true); h.setUint16(10, jamDos, true); h.setUint16(12, tglDos, true);
    h.setUint32(14, crc, true); h.setUint32(18, ukuran, true); h.setUint32(22, ukuran, true);
    h.setUint16(26, nama.length, true); h.setUint16(28, 0, true);
    bagian.push(h.buffer, nama, f.blob);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint16(12, jamDos, true);
    c.setUint16(14, tglDos, true); c.setUint32(16, crc, true); c.setUint32(20, ukuran, true);
    c.setUint32(24, ukuran, true); c.setUint16(28, nama.length, true);
    c.setUint32(42, posisi, true);
    pusat.push(c.buffer, nama);
    posisi += 30 + nama.length + ukuran;
  }
  const ukPusat = pusat.reduce((s, p) => s + p.byteLength, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, berkas.length, true); e.setUint16(10, berkas.length, true);
  e.setUint32(12, ukPusat, true); e.setUint32(16, posisi, true);
  return new Blob([...bagian, ...pusat, e.buffer], { type: 'application/zip' });
}

function namaZip() {
  const d = new Date();
  return `pencatat_motif_${hariIni()}_${dua(d.getHours())}${dua(d.getMinutes())}.zip`;
}
function bisaBagikan() {
  try {
    return !!(navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.zip', { type: 'application/zip' })] }));
  } catch (e) { return false; }
}

async function ekspor(bagikan) {
  if (!S.entri.length) return pesan('Belum ada entri untuk diekspor');
  const tombol = bagikan ? $('#tombol-bagikan') : $('#tombol-ekspor');
  const teksLama = tombol.textContent;
  tombol.disabled = true;
  tombol.textContent = 'Menyiapkan…';
  try {
    const zip = await buatZip(await buatBerkasEkspor());
    const nama = namaZip();
    if (bagikan) {
      await navigator.share({ files: [new File([zip], nama, { type: 'application/zip' })], title: nama });
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(zip);
      a.download = nama;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    }
    try { localStorage.setItem('pencatat.ekspor', String(Date.now())); } catch (e) { /* */ }
    pesan(`${nama} (${(zip.size / 1048576).toFixed(1)} MB) siap`, 4000);
    tampilDaftar();
  } catch (err) {
    if (err.name !== 'AbortError') pesan('Ekspor gagal: ' + err.message, 5000);
  } finally {
    tombol.disabled = false;
    tombol.textContent = teksLama;
  }
}
$('#tombol-ekspor').addEventListener('click', () => ekspor(false));
$('#tombol-bagikan').addEventListener('click', () => ekspor(true));

// ---------------------------------------------------------------------
// 10b. IMPOR ZIP LAMA  (kebalikan ekspor: ZIP -> entri + foto di HP ini)
//      Aturan aman: data di HP TIDAK pernah ditimpa diam-diam.
//      - kode belum ada di HP            -> "baru"  (dimasukkan)
//      - kode ada & nama motif sama      -> "sama"  (pengguna pilih: lewati / ganti)
//      - kode ada tapi nama motif beda   -> "beda"  (dimasukkan dengan kode baru + catatan kode asal)
// ---------------------------------------------------------------------

// Baca ZIP sepotong-sepotong (tidak memuat seluruh file ke memori HP)
async function bacaZip(file) {
  const ekor = new DataView(await file.slice(Math.max(0, file.size - 65557)).arrayBuffer());
  let p = -1;
  for (let i = ekor.byteLength - 22; i >= 0; i--) if (ekor.getUint32(i, true) === 0x06054b50) { p = i; break; }
  if (p < 0) throw new Error('File ini bukan ZIP.');
  const n = ekor.getUint16(p + 10, true), ukPusat = ekor.getUint32(p + 12, true), posPusat = ekor.getUint32(p + 16, true);
  const pusat = new DataView(await file.slice(posPusat, posPusat + ukPusat).arrayBuffer());
  const dek = new TextDecoder();
  const daftar = [];
  let q = 0;
  for (let i = 0; i < n; i++) {
    if (pusat.getUint32(q, true) !== 0x02014b50) throw new Error('ZIP rusak (daftar isi tidak terbaca).');
    const pn = pusat.getUint16(q + 28, true), pe = pusat.getUint16(q + 30, true), pk = pusat.getUint16(q + 32, true);
    daftar.push({
      nama: dek.decode(new Uint8Array(pusat.buffer, pusat.byteOffset + q + 46, pn)),
      metode: pusat.getUint16(q + 10, true), ukZ: pusat.getUint32(q + 20, true), posLokal: pusat.getUint32(q + 42, true),
    });
    q += 46 + pn + pe + pk;
  }
  async function ambil(e) {                 // -> Blob isi berkas
    const h = new DataView(await file.slice(e.posLokal, e.posLokal + 30).arrayBuffer());
    if (h.getUint32(0, true) !== 0x04034b50) throw new Error(`ZIP rusak di ${e.nama}`);
    const mulai = e.posLokal + 30 + h.getUint16(26, true) + h.getUint16(28, true);
    const data = file.slice(mulai, mulai + e.ukZ);
    if (e.metode === 0) return new Blob([await data.arrayBuffer()]);          // ZIP dari Pencatat (tanpa kompresi)
    if (e.metode === 8 && typeof DecompressionStream !== 'undefined')         // ZIP buatan Windows/HP (deflate)
      return new Response(data.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
    throw new Error(`Cara kompresi ${e.nama} tidak didukung.`);
  }
  return { daftar, ambil };
}

async function bacaTeksBlob(blob) {
  const buf = await blob.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch (e) { return new TextDecoder('windows-1252').decode(buf); }       // CSV yang sempat disimpan Excel
}

// CSV -> [{kolom: nilai}]  (tanda kutip, koma/titik koma, baris baru di dalam sel)
function uraiCSV(teks) {
  teks = teks.replace(/^\ufeff/, '');
  const ujung = teks.search(/\r?\n/);
  const pertama = ujung < 0 ? teks : teks.slice(0, ujung);
  const pemisah = (pertama.split(';').length > pertama.split(',').length) ? ';' : ',';
  const semua = [];
  let baris = [], sel = '', kutip = false;
  for (let i = 0; i < teks.length; i++) {
    const c = teks[i];
    if (kutip) {
      if (c === '"') { if (teks[i + 1] === '"') { sel += '"'; i++; } else kutip = false; } else sel += c;
    } else if (c === '"') kutip = true;
    else if (c === pemisah) { baris.push(sel); sel = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && teks[i + 1] === '\n') i++;
      baris.push(sel); semua.push(baris); baris = []; sel = '';
    } else sel += c;
  }
  if (sel !== '' || baris.length) { baris.push(sel); semua.push(baris); }
  if (!semua.length) return [];
  const judul = semua.shift().map(j => j.trim());
  return semua.filter(b => b.some(x => x.trim()))
    .map(b => Object.fromEntries(judul.map((j, i) => [j, b[i] == null ? '' : b[i]])));
}

const namaSama = (a, b) => isi(a).toLowerCase().replace(/\s+/g, ' ') === isi(b).toLowerCase().replace(/\s+/g, ' ');
const namaBerkas = jalur => jalur.split('/').pop();
const I = { r: null };                  // rencana impor yang sedang ditampilkan

async function siapkanImpor(file) {
  const zip = await bacaZip(file);
  const cari = akhir => zip.daftar.find(e => namaBerkas(e.nama).toLowerCase() === akhir);
  const eCsv = cari('entri_motif.csv');
  if (!eCsv) throw new Error('Di ZIP ini tidak ada entri_motif.csv. Pilih ZIP hasil Ekspor Pencatat.');
  const baris = uraiCSV(await bacaTeksBlob(await zip.ambil(eCsv)));
  const eLap = cari('laporan_foto.csv');
  const lap = eLap ? uraiCSV(await bacaTeksBlob(await zip.ambil(eLap))) : [];
  const foto = {};
  zip.daftar.forEach(e => {
    const m = /^(M\d{2})_(depan|samping|detail)\.(jpe?g|png|webp)$/i.exec(namaBerkas(e.nama));
    if (m) foto[`${m[1].toUpperCase()}_${m[2].toLowerCase()}`] = e;
  });

  await muatSemua();
  const kodeZip = baris.map(b => isi(b.kode).toUpperCase()).filter(k => /^M\d{2}$/.test(k));
  let maks = Math.max(0, ...S.entri.map(e => nomor(e.kode)), ...kodeZip.map(nomor));
  const sudahDiZip = new Set();
  const rencana = [];
  for (const b of baris) {
    const kode = isi(b.kode).toUpperCase();
    if (!/^M\d{2}$/.test(kode)) continue;
    const diKode = S.entri.find(e => e.kode === kode);
    let diHP = null, status = 'baru', kodeBaru = kode;
    if (diKode && namaSama(diKode.nama_lokal, b.nama_lokal)) { diHP = diKode; status = 'sama'; }
    else {
      // motif yang sama tapi nomornya beda (mis. ZIP HP lain yang dulu sudah diimpor dengan nomor baru)
      const kembar = isi(b.nama_lokal) && S.entri.find(e => e.kode !== kode && namaSama(e.nama_lokal, b.nama_lokal)
        && namaSama(e.perajin_nama, b.perajin_nama) && namaSama(e.tanggal_wawancara, b.tanggal_wawancara));
      if (kembar) { diHP = kembar; status = 'sama'; kodeBaru = kembar.kode; }
      else if (diKode || sudahDiZip.has(kode)) { diHP = diKode; status = 'beda'; kodeBaru = 'M' + dua(++maks); }
    }
    sudahDiZip.add(kode);
    rencana.push({ b, kode, kodeBaru, status, diHP, sudut: SUDUT.filter(s => foto[`${kode}_${s}`]) });
  }
  if (!rencana.length) throw new Error('Tidak ada entri di ZIP ini.');
  if (maks > 99) throw new Error('Nomor motif akan melewati M99. Hapus dulu entri yang tidak perlu.');
  return { file, zip, foto, lap, rencana };
}

function tampilRencanaImpor(r) {
  const n = { baru: 0, sama: 0, beda: 0 };
  r.rencana.forEach(x => { n[x.status]++; });
  const jFoto = r.rencana.reduce((s, x) => s + x.sudut.length, 0);
  $('#impor-ringkas').innerHTML = `<b>${esc(r.file.name)}</b>: ${r.rencana.length} entri, ${jFoto} foto.<br>` +
    `${n.baru} baru · ${n.sama} sudah ada di HP · ${n.beda} nomornya bentrok (diberi nomor baru)`;
  $('#impor-daftar').innerHTML = r.rencana.map(x => {
    const ket = x.status === 'baru' ? 'baru'
      : x.status === 'sama' ? (x.kodeBaru === x.kode ? 'sudah ada' : `sudah ada = ${x.kodeBaru}`)
        : `jadi ${x.kodeBaru}`;
    const judul = x.status === 'beda' && x.diHP
      ? `${esc(x.b.nama_lokal) || '(tanpa nama)'} <small>— di HP, ${esc(x.kode)} = ${esc(x.diHP.nama_lokal) || '(tanpa nama)'}</small>`
      : (esc(x.b.nama_lokal) || '(tanpa nama)');
    return `<li class="${x.status}"><b>${esc(x.kode)}</b><span>${judul} · foto ${x.sudut.length}/3</span><i>${ket}</i></li>`;
  }).join('');
  $('#impor-pilihan-sama').hidden = n.sama === 0;
  $('input[name="impor-sama"][value="lewati"]').checked = true;      // selalu mulai dari pilihan aman
  $('#impor-proses').textContent = n.beda
    ? 'Nomor yang bentrok diberi nomor baru, dan kode asalnya ditulis di Catatan entri itu. Saat dimasukkan ke laptop, periksa nomornya.'
    : '';
  $('#impor-mulai').disabled = false;
  $('#impor-panel').hidden = false;
  $('#impor-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function infoDariLaporan(lap, kodeAsal, kodeBaru, sudut) {
  const l = lap.find(x => isi(x.kode).toUpperCase() === kodeAsal && isi(x.sudut).toLowerCase() === sudut);
  if (!l) return { kode: kodeBaru, sudut, sumber: 'tidak tercatat', koreksi: 'diimpor dari ZIP tanpa laporan_foto', waktu: jamSekarang() };
  return {
    kode: kodeBaru, sudut, posisi: l.posisi_ukiran, elevasi: l.elevasi_derajat, target_elevasi: l.target_elevasi,
    miring: l.miring_derajat, batas_miring: l.batas_miring, putar: l.putar_derajat, target_putar: l.target_putar,
    batas_putar: l.batas_putar, alat_putar: l.alat_putar, sensor: l.sensor, tajam: l.tajam, terang: l.terang,
    lebar: l.lebar_px, tinggi: l.tinggi_px, waktu: l.waktu, sumber: l.sumber || 'kamera', koreksi: l.koreksi,
    waktu_file: l.waktu_file, pemotret: l.pemotret || '',
  };
}

async function fotoUntukHP(blob, nama) {       // -> { blob JPEG, thumb }
  let gb = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  let hasil = /\.jpe?g$/i.test(nama) ? new Blob([blob], { type: 'image/jpeg' }) : null;
  if (!hasil) {                                  // PNG/WebP -> JPEG supaya ekspor tetap .jpg
    const c = document.createElement('canvas');
    c.width = gb.width; c.height = gb.height;
    c.getContext('2d').drawImage(gb, 0, 0);
    hasil = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.92));
  }
  const thumb = await kecilkan(gb, 320);
  if (gb.close) gb.close();
  gb = null;
  return { blob: hasil, thumb };
}

async function jalankanImpor(r, gantiSama) {
  let nEntri = 0, nFoto = 0, dilewati = 0, urut = 0;
  const proses = $('#impor-proses');
  for (const x of r.rencana) {
    if (x.status === 'sama' && !gantiSama) { dilewati++; continue; }
    proses.textContent = `Memasukkan ${x.kodeBaru} (${nEntri + dilewati + 1}/${r.rencana.length})…`;
    const e = {};
    KOLOM.forEach(k => { e[k] = isi(x.b[k]); });
    e.contoh = '';
    e.kode = x.kodeBaru;
    e.kode_izin = e.kode_izin.toUpperCase();
    ['tampil_nama', 'tampil_bengkel', 'tampil_kontak', 'tampil_foto'].forEach(k => {
      e[k] = ['ya', 'y', '1', 'boleh'].includes(e[k].toLowerCase()) ? 'ya' : 'tidak';
    });
    if (x.kodeBaru !== x.kode && !e.catatan.includes('[impor: kode asal'))
      e.catatan = `${e.catatan ? e.catatan + ' ' : ''}[impor: kode asal ${x.kode}, ${r.file.name}]`;
    const lapDepan = r.lap.find(l => isi(l.kode).toUpperCase() === x.kode && isi(l.sudut).toLowerCase() === 'depan');
    const lama = x.status === 'sama' ? x.diHP : null;
    e._posisi = (lama && lama._posisi) || (lapDepan && ['berdiri', 'rebah'].includes(lapDepan.posisi_ukiran) ? lapDepan.posisi_ukiran : 'berdiri');
    if (lama && lama._arahDepan) e._arahDepan = lama._arahDepan;
    e._dibuat = lama ? lama._dibuat : Date.now() + urut++;
    e._diubah = Date.now();
    e._impor = r.file.name;
    await simpanEntri(e);
    for (const s of x.sudut) {                   // foto dibaca 1 per 1 supaya memori HP cukup
      const nama = r.foto[`${x.kode}_${s}`].nama;
      const f = await fotoUntukHP(await r.zip.ambil(r.foto[`${x.kode}_${s}`]), nama);
      await simpanFoto(e.kode, s, { blob: f.blob, thumb: f.thumb, info: infoDariLaporan(r.lap, x.kode, e.kode, s) });
      nFoto++;
    }
    nEntri++;
  }
  return { nEntri, nFoto, dilewati };
}

$('#tombol-impor').addEventListener('click', () => {
  $('#pilih-zip').value = '';
  $('#pilih-zip').click();
});
$('#pilih-zip').addEventListener('change', async ev => {
  const file = ev.target.files && ev.target.files[0];
  if (!file) return;
  const tombol = $('#tombol-impor');
  tombol.disabled = true;
  tombol.textContent = 'Membaca ZIP…';
  try {
    I.r = await siapkanImpor(file);
    tampilRencanaImpor(I.r);
  } catch (err) {
    I.r = null;
    pesan(`Impor gagal: ${err.message}`, 6000);
  } finally {
    tombol.disabled = false;
    tombol.textContent = '📥 Impor ZIP';
  }
});
$('#impor-batal').addEventListener('click', () => {
  I.r = null;
  $('#impor-panel').hidden = true;
});
$('#impor-mulai').addEventListener('click', async () => {
  if (!I.r) return;
  const tombol = $('#impor-mulai');
  tombol.disabled = true;
  $('#impor-batal').disabled = true;
  const ganti = ($('input[name="impor-sama"]:checked') || {}).value === 'ganti';
  try {
    const h = await jalankanImpor(I.r, ganti);
    tandaiUbah();
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* */ }
    $('#impor-panel').hidden = true;
    I.r = null;
    pesan(`Impor selesai: ${h.nEntri} entri, ${h.nFoto} foto` + (h.dilewati ? `, ${h.dilewati} dilewati` : ''), 5000);
    await tampilDaftar();
  } catch (err) {
    $('#impor-proses').textContent = `Impor berhenti: ${err.message}. Entri yang sudah masuk tetap tersimpan.`;
    tombol.disabled = false;
  } finally {
    $('#impor-batal').disabled = false;
  }
});

// ---------------------------------------------------------------------
// 11. SETELAN
// ---------------------------------------------------------------------
function bukaSetelan(dariRiwayat = false) {
  $('#set-samping').value = setelan.samping;
  $('#set-miring').value = setelan.tolMiring;
  $('#set-putar').value = setelan.tolPutar;
  $('#versi').textContent = VERSI;
  infoPenyimpanan();
  if (!dariRiwayat) history.pushState({ layar: 'setelan' }, '');
  tampilLayar('setelan');
}
$('#tombol-setelan').addEventListener('click', async () => {
  if (S.layar === 'setelan') return;
  await simpanSekarang();
  bukaSetelan();
});
[['#set-samping', 'samping', 20, 90], ['#set-miring', 'tolMiring', 1, 5], ['#set-putar', 'tolPutar', 1, 10]]
  .forEach(([id, k, min, max]) => $(id).addEventListener('change', ev => {
    const v = parseFloat(ev.target.value);
    if (isNaN(v)) return;
    setelan[k] = batas(v, min, max);
    ev.target.value = setelan[k];
    simpanSetelan();
    pesan('Setelan disimpan');
  }));
$('#tombol-hapus-semua').addEventListener('click', async () => {
  const jawab = prompt('Semua entri dan foto di HP ini akan dihapus.\nKetik HAPUS untuk melanjutkan:');
  if (jawab !== 'HAPUS') return;
  await jalan('entri', 'readwrite', s => s.clear());
  await jalan('foto', 'readwrite', s => s.clear());
  try { localStorage.removeItem('pencatat.ubah'); } catch (e) { /* */ }
  pesan('Semua data dihapus');
  await muatSemua();
  infoPenyimpanan();
});

// ---------------------------------------------------------------------
// 12. MULAI
// ---------------------------------------------------------------------
(async function mulai() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  try {
    await bukaDB();
  } catch (err) {
    document.body.innerHTML = '<p style="padding:16px">Penyimpanan HP tidak bisa dibuka. Jangan pakai mode Penyamaran (Incognito).</p>';
    return;
  }
  history.replaceState({ layar: 'daftar' }, '');
  tampilLayar('daftar');
  await tampilDaftar();
})();
