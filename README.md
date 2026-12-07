# RAB RewangOS 2027

Dashboard web statis untuk menyusun Rencana Anggaran Biaya (RAB) RewangOS periode Januari–Desember 2027.

**Status: DRAF — belum disetujui founder.** Item inti Aktif hanya sebagai baseline perhitungan, bukan persetujuan belanja.

## Cara membuka

Tidak perlu install apa pun — cukup buka file `index.html` di browser (klik dua kali), atau aktifkan GitHub Pages pada repo ini (Settings → Pages → Deploy from branch → `main` → `/ (root)`).

## Yang bisa dilakukan

- Melihat ringkasan: subtotal inti aktif, PPN, contingency, TOTAL RAB INTI, total opsional aktif, dan total inti + opsional aktif.
- Mengaktifkan / menonaktifkan item, mengedit volume & harga satuan, dan mengubah tanda PPN per item — total dihitung ulang otomatis.
- Memilih provider hosting (9 opsi) untuk item A2, dengan override harga manual.
- Mengubah pengaturan PPN (11%), contingency (10%), dan kurs (Rp18.400/USD). Mengubah kurs **tidak** mengubah otomatis harga satuan yang sudah dikonversi ke Rupiah — sesuai model Excel.
- Filter berdasarkan kategori / kelompok, cari item, tambah & hapus item.
- Export CSV & JSON, dan reset ke data Excel awal.
- Perubahan tersimpan di browser (localStorage).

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

- `index.html` — dashboard mandiri (CSS + JS inline, tanpa build step, tanpa dependensi eksternal).
- `data/rab.json` — data mentah: 24 item (A1–E6), 9 opsi hosting, pengaturan, catatan & sumber — supaya repo ini bisa diaudit.

Sumber data: `RAB_RewangOS_2027_interaktif__2.xlsx` (file RAB RewangOS 2027). Harga referensi dicek 7 Desember 2026; harga, promo, pajak, region, serta add-on dapat berubah — buka tautan sumber sebelum pembelian.
