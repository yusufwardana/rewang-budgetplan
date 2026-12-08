# RAB RewangOS 2027

Aplikasi dashboard untuk menyusun Rencana Anggaran Biaya (RAB) RewangOS periode Januari–Desember 2027, dengan API dan penyimpanan SQLite.

**Status: DRAF — belum disetujui founder.** Item inti Aktif hanya sebagai baseline perhitungan, bukan persetujuan belanja.

## Cara menjalankan

Gunakan Node.js 22 dan install dependensi dengan `npm install` atau `bun install`. Jalankan `npm run dev` untuk mode pengembangan. Untuk produksi, jalankan `npm run build`, lalu `npm start` dengan konfigurasi environment dan database SQLite yang sesuai. Aplikasi memakai API server; membuka `index.html` langsung sebagai file statis tidak menyediakan fungsi autentikasi maupun persistensi SQLite.

## Yang bisa dilakukan

- Melihat ringkasan: subtotal inti aktif, PPN, contingency, TOTAL RAB INTI, total opsional aktif, dan total inti + opsional aktif.
- Mengaktifkan / menonaktifkan item, mengedit volume & harga satuan, dan mengubah tanda PPN per item — total dihitung ulang otomatis.
- Memilih provider hosting (9 opsi) untuk item A2, dengan override harga manual.
- Mengubah pengaturan PPN (11%), contingency (10%), dan kurs (Rp18.400/USD). Mengubah kurs **tidak** mengubah otomatis harga satuan yang sudah dikonversi ke Rupiah — sesuai model Excel.
- Filter berdasarkan kategori / kelompok, cari item, tambah & hapus item.
- Export CSV & JSON, dan reset ke data Excel awal.
- Perubahan disimpan melalui API ke database SQLite setelah mode edit dibuka. Mode baca tetap mendukung simulasi lokal yang tidak dipersistenkan.

## Baseline (terverifikasi sama dengan Excel)

| Ukuran | Nilai |
|---|---|
| Subtotal inti aktif | Rp78.832.780 |
| PPN (hanya item bertanda Ya) | Rp1.089 |
| Contingency 10% × (subtotal + PPN) | Rp7.883.387 |
| **TOTAL RAB INTI** | **Rp86.717.256** |
| Item aktif / nonaktif | 17 / 7 |
| Total opsional aktif | Rp0 |

Rumus: PPN hanya pada item bertanda Ya; contingency = 10% × (subtotal inti + PPN inti); item opsional tidak masuk TOTAL RAB INTI dan tidak ikut contingency.

## Data

- `index.html` — struktur antarmuka dan sistem desain SaaS Light.
- `src/main.ts` — interaksi UI, kalkulasi, autentikasi, dan integrasi API.
- `src/server/` dan `api/` — API serta penyimpanan SQLite.
- `docs/REWANGOS-2027-UI-REDESIGN.md` — keputusan desain, batas kompatibilitas, dan checklist regresi.
- `data/rab.json` — data mentah: 24 item (A1–E6), 9 opsi hosting, pengaturan, catatan & sumber — supaya repo ini bisa diaudit.

Sumber data: `RAB_RewangOS_2027_interaktif__2.xlsx` (file RAB RewangOS 2027). Harga referensi dicek 7 Desember 2026; harga, promo, pajak, region, serta add-on dapat berubah — buka tautan sumber sebelum pembelian.
