# Pencatat Motif — JEPARA WOODTECH

Alat lapangan untuk peneliti. Dengan **1 HP Android** di bengkel perajin:

1. isi **kartu entri** (10 bidang wajib) → nilai **SKD** langsung terlihat;
2. ambil **foto 3 sudut** (depan, samping, detail) dengan **pemandu sudut**, atau **unggah** foto kiriman perajin dari galeri;
3. **ekspor 1 file ZIP** berisi `entri_motif.csv` + `foto_asli/M01_depan.jpg` … → dimasukkan ke laptop proyek dengan skrip.

Data **hanya tersimpan di HP**. Tidak ada yang dikirim ke internet. Halaman ini tidak berisi data perajin.

---

## A. Memasang di GitHub Pages (sekali saja, ±10 menit)

Kamera di browser HP hanya mau menyala di alamat `https://`. GitHub Pages memberi alamat itu gratis.

1. Buka **github.com** → login → tombol **New** (repository baru).
2. Nama repository: `pencatat-motif` → pilih **Public** → **Create repository**.
3. Klik **uploading an existing file** → seret **semua isi folder `pencatat/`**:
   `index.html`, `app.js`, `gaya.css`, `sw.js`, `manifest.webmanifest`, `ikon-192.png`, `ikon-512.png`, `README.md`
   → **Commit changes**.
4. Buka **Settings → Pages** → *Source*: **Deploy from a branch** → *Branch*: **main**, folder **/ (root)** → **Save**.
5. Tunggu 1–2 menit, lalu muat ulang halaman Settings → Pages. Alamatnya muncul:
   `https://NAMA-AKUN.github.io/pencatat-motif/`

> **Jangan** upload folder `data/`, `laporan/`, atau file CSV ke repository ini. Data perajin tidak boleh publik.

## B. Memasang di HP (sekali saja)

1. Buka alamat tadi di **Chrome** HP (sambil ada internet).
2. Menu **⋮ → Tambahkan ke layar utama / Instal aplikasi**.
3. Buka dari ikon baru di layar utama → tekan **＋ Motif baru** → **Buka kamera pemandu** → **Izinkan** kamera.
4. Nyalakan **Putar otomatis** di HP, kalau ingin memotret ukiran yang lebar dengan HP melebar.
5. **Uji coba sekali di rumah**: 1 entri lengkap → Ekspor ZIP → coba di laptop (bagian D), lalu hapus entri uji.

Setelah dibuka sekali, aplikasi **tetap bisa dipakai tanpa internet** di bengkel.

### Pindah HP, versi baru, atau data terhapus: Impor ZIP
1. Simpan file ZIP hasil **Ekspor** sebelumnya di HP (misalnya di folder Download).
2. Di layar daftar, tekan **📥 Impor ZIP** → pilih ZIP-nya.
3. Pencatat menampilkan **daftar periksa** dulu:
   - **baru**: belum ada di HP → dimasukkan;
   - **sudah ada**: motif yang sama sudah ada → pilih *Biarkan yang di HP* (aman) atau *Ganti dengan isi ZIP*;
   - **jadi Mxx**: nomornya sama tapi motifnya beda (misalnya ZIP dari HP lain) → diberi nomor baru, kode asalnya ditulis di Catatan.
4. Tekan **📥 Impor**. Entri, foto, dan catatan sudut foto masuk lagi tanpa perlu mengetik ulang. Fotonya tidak dikompres ulang.

Sebaiknya impor **ZIP terbaru dari HP yang sama** saja. ZIP dari HP lain membuat nomor motif berbeda dengan yang tercatat di laptop.

## C. Di bengkel

1. **Lembar persetujuan (02) ditandatangani dulu.** Tanpa izin, entri tidak masuk aplikasi.
2. **＋ Motif baru**. Kode `M01`, `M02`, … dibuat otomatis. Tulis juga kode ini di kartu kertas.
3. Isi bidang 1–10. Kotak **SKD** di atas menunjukkan bidang yang masih kurang.
   - Motif kedua dari perajin yang sama: **Salin data perajin dari entri lain**.
   - Info yang tidak boleh dipublikasikan: blok kalimatnya, lalu tekan **Tandai rahasia [TP]**.
4. **Buka kamera pemandu** (HP di tripod):
   - Pilih **Ukiran berdiri** (di dinding atau tegak) atau **Ukiran rebah** (di meja, difoto dari atas).
   - **DEPAN**: luruskan HP sampai **titik masuk lingkaran** (hijau) → tekan tombol bulat → timer 2 detik → foto.
   - **SAMPING**: geser tripod melingkar sampai **jarum masuk zona hijau (45°)**. Kamera tetap menghadap ukiran.
   - **DETAIL**: dekatkan, isi **kotak kuning** dengan bagian khas motif.
   - Setelah jepret, periksa peringatan **BURAM / GELAP / TERANG** → **Simpan** atau **Ulangi**.
5. **Foto kiriman perajin** (atau foto yang sudah ada di galeri HP):
   - Di bidang 8, tekan **🖼 Unggah** di bawah sudutnya (Depan / Samping / Detail) → pilih foto.
   - Rapikan: perspektif (boleh **Lewati**), luruskan, potong 4:3 → **Selesai**.
   - Pilih **dipotret oleh** (perajin / peneliti / orang lain) → **Simpan foto**.
   - Minta perajin mengirim lewat WhatsApp sebagai **Dokumen**, supaya foto tidak dikecilkan.
   - Sudutnya tidak bisa diukur, jadi foto ini ditandai `galeri` di `laporan_foto.csv`.
6. **Ekspor ZIP** sebelum pulang dari tiap bengkel (sebagai cadangan).

Tombol jepret hanya aktif kalau HP lurus dan diam. Kalau sensor bermasalah, tekan **Abaikan sensor**. Kejadian ini tercatat di `laporan_foto.csv`.

## D. Di laptop

> **Jangan salin manual menimpa file** di folder data laptop: nomor motif di HP bisa berbeda dengan di laptop.

1. Pindahkan ZIP dari HP ke folder **Downloads** laptop (kabel USB atau tombol **Bagikan**; jangan lewat penyimpanan online).
2. Di folder proyek:
   - `python masukkan_zip_pencatat.py --coba` → lihat dulu apa yang akan berubah;
   - `python masukkan_zip_pencatat.py` → memasukkan (nomor HP diterjemahkan otomatis, ada cadangan).
3. Petunjuk lengkap ada di laptop proyek: `data/PETUNJUK_ZIP_PENCATAT.md`.

HP adalah **sumber utama data**. Kalau ada yang perlu diperbaiki, perbaiki di HP lalu ekspor ulang. ZIP selalu berisi **semua** entri dari HP itu.
Sebaiknya jangan buka lalu *Save* CSV di Excel, karena angka 0 di depan nomor HP bisa hilang.

## Catatan teknis (bekal tanya-jawab juri)

- **Waterpass**: sensor orientasi HP (alpha, beta, gamma) diubah menjadi arah gravitasi. Dari situ dihitung **kemiringan kamera** dan **putaran seperti setir**. Batas lurus ±3° (bisa diubah di Setelan). Petunjuk di layar menyebut arah gerak (mis. "kamera terlalu menunduk — dongakkan sedikit").
- **Sudut samping 45°**: giroskop mencatat arah kamera saat foto depan. Saat foto samping, selisih arahnya diukur. Batas ±5°. HP baru dicek "diam" setelah tombol jepret ditekan (sesudah timer), jadi tidak perlu menunggu sebelum menekan.
- **Mutu foto**: kecerahan rata-rata, dan ketajaman dihitung dari variasi tepi (Laplacian).
- **`laporan_foto.csv`**: sudut terukur untuk setiap foto. Ini bukti bahwa protokol foto diterapkan sama untuk semua motif.
  Kolom `sumber` (kamera / galeri) dan `pemotret` (peneliti / perajin / lainnya) memisahkan foto terukur dari foto kiriman.
- **SKD di HP** memakai aturan yang sama dengan `build.py`. Sudah diuji: hasil keduanya sama.
