// NOTE (Vercel fix): self-contained copy for the serverless entry point.
// Vercel compiles api/*.ts but does not bundle files outside api/, so the API must not
// import outside api/. Keep in sync with the matching file under src/.
import type { CategoryName, HostingOption, ItemVariant, RabState } from './types.js';

export const CATEGORIES: CategoryName[] = [
  'Infrastruktur & Platform',
  'Pengembangan',
  'Operasional & Konten',
  'Pemasaran & Akuisisi',
  'Opsional'
];

export const ITEM_VARIANTS_BY_CODE: Record<string, ItemVariant[]> = {
  A1: [
    {
      nama: 'Free Tier ($0/bln)',
      item_title: 'Supabase Free Tier ($0/bln)',
      harga_satuan: 0,
      keterangan: '500 MB DB, 50k MAU, auto-pause setelah 7 hari tidak aktif (hanya tahap dev).'
    },
    {
      nama: 'Pro ($25/bln · Baseline)',
      item_title: 'Supabase Pro (upgrade dari Free)',
      harga_satuan: 460000,
      keterangan: 'Tanpa auto-pause, 8 GB DB, 100 GB storage, 100k MAU ($25 × Rp18.400).'
    },
    {
      nama: 'Pro + Small Compute (~$30/bln)',
      item_title: 'Supabase Pro + Small Compute (~$30/bln)',
      harga_satuan: 552000,
      keterangan: 'Pro + compute Small (2 GB RAM) untuk traffic produksi awal ($30 × Rp18.400).'
    },
    {
      nama: 'Pro + Medium Compute (~$75/bln)',
      item_title: 'Supabase Pro + Medium Compute (~$75/bln)',
      harga_satuan: 1380000,
      keterangan: 'Pro + compute Medium (4 GB RAM) saat query & user concurrent meningkat ($75 × Rp18.400).'
    }
  ],
  A3: [
    {
      nama: 'Subdomain rewang.cosmiclabs.web.id',
      item_title: 'Subdomain rewang.cosmiclabs.web.id (Gratis)',
      harga_satuan: 0,
      ppn: 'Tidak',
      keterangan: 'Alternatif gratis memakai subdomain internal tanpa beli domain baru.'
    },
    {
      nama: '.my.id Tahun 1 (Promo · Baseline)',
      item_title: 'Domain rewang.my.id — tahun pertama',
      harga_satuan: 9900,
      ppn: 'Ya',
      keterangan: 'Harga registrasi tahun pertama .my.id di DomaiNesia (ex-PPN).'
    },
    {
      nama: '.my.id Perpanjang / Normal',
      item_title: 'Domain rewang.my.id — tarif perpanjangan',
      harga_satuan: 35000,
      ppn: 'Ya',
      keterangan: 'Tarif perpanjangan tahunan standar domain .my.id (ex-PPN).'
    },
    {
      nama: '.id Tahun 1 (Promo DomaiNesia)',
      item_title: 'Domain rewang.id — promo tahun pertama',
      harga_satuan: 99000,
      ppn: 'Ya',
      keterangan: 'Domain .id nasional (perpanjang normal ~Rp249.000/thn ex-PPN).'
    }
  ],
  A4: [
    {
      nama: 'FlowKirim Free (100 pesan/bln)',
      item_title: 'FlowKirim Free (OTP WhatsApp 100 pesan/bln)',
      harga_satuan: 0,
      keterangan: 'Gratis 100 pesan/bln dengan watermark & token kedaluwarsa (uji coba).'
    },
    {
      nama: 'FlowKirim Basic (3.000 pesan/bln · Baseline)',
      item_title: 'FlowKirim Basic (OTP WhatsApp)',
      harga_satuan: 35000,
      keterangan: 'Tanpa watermark, token permanen, 3.000 pesan/bln via WhatsApp unofficial.'
    },
    {
      nama: 'FlowKirim Pro',
      item_title: 'FlowKirim Pro (OTP WhatsApp)',
      harga_satuan: 99000,
      keterangan: 'Kuota pesan & perangkat lebih tinggi untuk volume OTP/notifikasi menengah.'
    },
    {
      nama: 'FlowKirim Business',
      item_title: 'FlowKirim Business (OTP WhatsApp)',
      harga_satuan: 199000,
      keterangan: 'Paket unofficial tertinggi sebelum bermigrasi ke Official Meta Cloud API.'
    }
  ],
  A5: [
    {
      nama: 'by.U Hemat (kuota mini/masa aktif)',
      harga_satuan: 25000,
      keterangan: 'Kartu digital Telkomsel tanpa hangus, paket hemat untuk perangkat OTP WA.'
    },
    {
      nama: 'by.U / Paket Reguler 10GB (Baseline)',
      harga_satuan: 50000,
      keterangan: 'Estimasi paket bulanan stabil 10 GB + pulsa cadangan nomor bisnis.'
    },
    {
      nama: 'Telkomsel / XL Bulanan 25GB+',
      harga_satuan: 75000,
      keterangan: 'Paket Super Seru / Xtra Combo untuk operasional CS + WA Web aktif.'
    },
    {
      nama: 'Dual-SIM Backup + Paket Besar',
      harga_satuan: 120000,
      keterangan: 'Dua operator berbeda sebagai failover koneksi dan nomor CS terpisah.'
    }
  ],
  A6: [
    {
      nama: '100% QRIS 0,7% (1.200 trx @ Rp200rb)',
      harga_satuan: 1680000,
      keterangan: 'Simulasi seluruh pembayaran via QRIS MDR 0,7% (incl. PPN).'
    },
    {
      nama: 'Campuran GoPay/QRIS/VA (Baseline Excel)',
      harga_satuan: 1994880,
      keterangan: 'Skenario campuran metode bayar (100 trx/bln) dari model file sumber.'
    },
    {
      nama: 'Dominan E-Wallet 2% (1.200 trx @ Rp200rb)',
      harga_satuan: 4800000,
      keterangan: 'Simulasi mayoritas GoPay/ShopeePay/DANA tarif ~2% per transaksi.'
    },
    {
      nama: 'Dominan Virtual Account (Rp4.000+PPN/trx)',
      harga_satuan: 5328000,
      keterangan: 'Simulasi 1.200 transaksi VA/tahun @ Rp4.440 inklusif PPN.'
    }
  ],
  B1: [
    {
      nama: 'Scope Minimal (Freelancer Lepas)',
      harga_satuan: 4500000,
      keterangan: 'Fokus 3 fitur inti CRUD pencarian buyer, ulasan, dan pekerja tanpa styling ekstra.'
    },
    {
      nama: 'Freelancer Senior / Tim Kecil (Baseline)',
      harga_satuan: 7500000,
      keterangan: 'Admin dashboard Fase 1 lengkap dengan filter, moderasi, dan QA fungsional.'
    },
    {
      nama: 'Software House Starter (Agency)',
      harga_satuan: 15000000,
      keterangan: 'Standar agency UMKM/startup Indonesia untuk 3-5 modul + UI/UX & dokumentasi.'
    }
  ],
  B2: [
    {
      nama: 'Mandiri / Internal + QA Dasar',
      harga_satuan: 1000000,
      keterangan: 'Pengaturan key production & verifikasi callback dilakukan oleh tim internal.'
    },
    {
      nama: 'Freelancer Integrasi + E2E (Baseline)',
      harga_satuan: 2500000,
      keterangan: 'Setup production, sinkronisasi webhook, dan uji bayar end-to-end semua kanal.'
    },
    {
      nama: 'Agency + Pendampingan KYC & Audit',
      harga_satuan: 4500000,
      keterangan: 'Termasuk pendampingan dokumen KYC merchant dan hardening keamanan callback.'
    }
  ],
  B3: [
    {
      nama: 'Audit & Fix Ringan (Mobile 390px)',
      harga_satuan: 1500000,
      keterangan: 'Perbaikan layout responsif dasar dan reduce-motion.'
    },
    {
      nama: 'QA Mobile + Timeline Klaim (Baseline)',
      harga_satuan: 3000000,
      keterangan: 'Audit UX menyeluruh, wizard klaim, aksesibilitas, dan uji lintas perangkat.'
    },
    {
      nama: 'Usability Test + Redesign Parsial',
      harga_satuan: 5500000,
      keterangan: 'Termasuk sesi uji pengguna nyata + perombakan komponen mobile bermasalah.'
    }
  ],
  B4: [
    {
      nama: 'Pin Lokasi Sederhana (Leaflet Dasar)',
      harga_satuan: 2000000,
      keterangan: 'Tampilan peta titik lokasi pekerja tanpa geocoding otomatis atau clustering.'
    },
    {
      nama: 'Peta Interaktif + Filter Radius (Baseline)',
      harga_satuan: 4000000,
      keterangan: 'Integrasi Leaflet lengkap dengan filter jarak dan popup profil pekerja.'
    },
    {
      nama: 'Clustering + Geocoding + Mobile UX',
      harga_satuan: 6500000,
      keterangan: 'Pencarian alamat, marker clustering performa tinggi, dan optimasi sentuh mobile.'
    }
  ],
  B5: [
    {
      nama: 'Form Modal Sederhana',
      harga_satuan: 1000000,
      keterangan: 'UI dasar penautan nomor WA di halaman akun tanpa alur recovery tambahan.'
    },
    {
      nama: 'UI Dashboard + Error Handling (Baseline)',
      harga_satuan: 2000000,
      keterangan: 'Alur UI lengkap OTP link mode, validasi nomor duplikat, dan feedback status.'
    },
    {
      nama: 'Flow Lengkap + Edge-case QA',
      harga_satuan: 3500000,
      keterangan: 'Termasuk skenario migrasi massal user lama dan logging audit penautan.'
    }
  ],
  C1: [
    {
      nama: 'Shift Ringan / Dibantu Founder',
      harga_satuan: 750000,
      keterangan: 'Operasional paruh waktu ~2 jam/hari untuk volume transaksi awal.'
    },
    {
      nama: 'Part-time Admin/CS Solo (Baseline)',
      harga_satuan: 1500000,
      keterangan: 'Honor part-time standar area Solo Raya untuk CS buyer/pekerja & klaim.'
    },
    {
      nama: 'Full-time UMK Surakarta 2026',
      harga_satuan: 2570000,
      keterangan: 'Mengacu UMK Kota Solo 2026 sebesar Rp2.570.000/bulan untuk 1 admin penuh.'
    },
    {
      nama: 'CS Berpengalaman / Shift + Lembur',
      harga_satuan: 3500000,
      keterangan: 'CS berpengalaman dengan cakupan akhir pekan/jam malam.'
    }
  ],
  C2: [
    {
      nama: 'Batch Mingguan Ringan',
      harga_satuan: 250000,
      keterangan: 'Verifikasi profil pekerja dikumpulkan mingguan (<30 pendaftar/bln).'
    },
    {
      nama: 'Honor Moderasi Standar (Baseline)',
      harga_satuan: 500000,
      keterangan: 'Verifikasi berkala, cek foto/izin tampil, dan pembersihan profil nonaktif.'
    },
    {
      nama: 'Verifikasi Intensif + Video/Call Check',
      harga_satuan: 1000000,
      keterangan: 'Wawancara singkat & verifikasi identitas berlapis untuk tiap pekerja baru.'
    }
  ],
  C3: [
    {
      nama: 'Starter UMKM (10 Feed Freelancer)',
      harga_satuan: 400000,
      keterangan: 'Paket desain konten sosial media starter UMKM (10–12 desain statis/bln).'
    },
    {
      nama: 'Desain + Copy Bulanan (Baseline)',
      harga_satuan: 750000,
      keterangan: 'Produksi rutin materi landing, promo lokal, dan copywriting iklan.'
    },
    {
      nama: 'Agency Growth (15+ Feed & Reels)',
      harga_satuan: 1800000,
      keterangan: 'Paket agensi UMKM mencakup carousel, video pendek/Reels, dan laporan.'
    }
  ],
  C4: [
    {
      nama: 'Template Internal Ringkas',
      harga_satuan: 750000,
      keterangan: 'Dokumen SOP inti dalam format Notion/PDF disusun cepat.'
    },
    {
      nama: 'Paket SOP Operasional & Klaim (Baseline)',
      harga_satuan: 1500000,
      keterangan: 'SOP verifikasi, penanganan klaim garansi, dan panduan admin lengkap.'
    },
    {
      nama: 'SOP Lengkap + Video Panduan Admin',
      harga_satuan: 3000000,
      keterangan: 'Playbook operasional tertulis plus rekaman walkthrough sistem.'
    }
  ],
  D1: [
    {
      nama: 'Mikro Uji Coba (~Rp17rb/hari)',
      harga_satuan: 500000,
      keterangan: 'Uji validasi awal copy & audiens lokal Solo Raya budget minimal.'
    },
    {
      nama: 'Plafon Uji Solo Raya (Baseline)',
      harga_satuan: 1000000,
      keterangan: 'Plafon uji bulanan Meta/Google Ads sesuai asumsi awal founder.'
    },
    {
      nama: 'Optimal Meta/Google (Rp50rb/hari)',
      harga_satuan: 1500000,
      keterangan: 'Budget harian rekomendasi Rp50.000/hari agar fase learning algoritma optimal.'
    },
    {
      nama: 'Skala Agresif + Management Fee',
      harga_satuan: 3000000,
      keterangan: 'Ad spend Rp2–2,5 jt/bln ditambah biaya optimasi freelancer iklan.'
    }
  ],
  D2: [
    {
      nama: 'Hemat (X-Banner + 1 Rim Brosur Solo)',
      harga_satuan: 400000,
      keterangan: 'Acuan cetak Solo: 1–2 X-Banner (~Rp50rb) + brosur A4 1 rim (~Rp300rb).'
    },
    {
      nama: 'Standar Komunitas/Hajatan (Baseline)',
      harga_satuan: 750000,
      keterangan: 'Spanduk MMT outdoor, brosur, dan dukungan kehadiran acara komunitas.'
    },
    {
      nama: 'Booth Mini + Merchandise/Doorprize',
      harga_satuan: 1500000,
      keterangan: 'Aktivasi lebih meriah dengan backdrop, pamflet, dan suvenir peserta.'
    }
  ],
  D3: [
    {
      nama: 'Batch Awal Terbatas (60 × Rp25rb)',
      harga_satuan: 1500000,
      keterangan: 'Voucher diskon perdana terbatas untuk 60 pembeli awal.'
    },
    {
      nama: 'Cadangan Promo Perdana (Baseline)',
      harga_satuan: 3000000,
      keterangan: 'Plafon subsidi promo peluncuran untuk akuisisi pembeli pertama.'
    },
    {
      nama: 'Ekspansi Peluncuran (200 × Rp30rb)',
      harga_satuan: 6000000,
      keterangan: 'Program referral + insentif kredit untuk mendorong repeat order.'
    }
  ],
  E1: [
    {
      nama: 'Twilio WhatsApp (Acuan Awal · Baseline)',
      harga_satuan: 982.56,
      keterangan: 'Tarif referensi awal ($0,05 + $0,0034) × Rp18.400 per verifikasi.'
    },
    {
      nama: 'Twilio WhatsApp Terbaru ($0,055)',
      harga_satuan: 1012,
      keterangan: 'Tarif verifikasi $0,05 + channel WA $0,005 × kurs Rp18.400.'
    },
    {
      nama: 'Twilio SMS Indonesia (~$0,095)',
      harga_satuan: 1748,
      keterangan: 'Perkiraan bila memakai jalur SMS OTP internasional untuk nomor Indonesia.'
    }
  ],
  E2: [
    {
      nama: 'FlowKirim Official (Baseline)',
      harga_satuan: 175000,
      keterangan: 'Langganan platform FlowKirim Meta Cloud API (belum termasuk tarif pesan Meta).'
    },
    {
      nama: 'BSP Menengah (Qontak/WATI Starter)',
      harga_satuan: 450000,
      keterangan: 'Alternatif BSP resmi dengan inbox tim CS dasar dan automasi ringan.'
    },
    {
      nama: 'BSP Enterprise / Multi-Agent',
      harga_satuan: 950000,
      keterangan: 'Platform WA Business API skala besar dengan multi-agent & CRM integrasi.'
    }
  ],
  E3: [
    {
      nama: 'Tier Diskon Meta (>750rb msg/bln)',
      harga_satuan: 338.82,
      keterangan: 'Tarif diskon volume tinggi (-5% dari list rate domestik Indonesia).'
    },
    {
      nama: 'Domestik Indonesia 2026 (Baseline)',
      harga_satuan: 356.65,
      keterangan: 'Rate card resmi Meta kategori Authentication untuk nomor Indonesia.'
    },
    {
      nama: 'Authentication-International Rate',
      harga_satuan: 1940.13,
      keterangan: 'Berlaku bila entitas/WABA tidak memenuhi syarat tarif domestik lokal.'
    }
  ],
  E4: [
    {
      nama: 'Promo .com Tahun 1 (Rp135rb ex-PPN)',
      item_title: 'Domain .com — promo tahun pertama',
      harga_satuan: 135000,
      keterangan: 'Harga promo registrasi tahun pertama .com di registrar lokal Indonesia.'
    },
    {
      nama: '.com Tahun 1 Standar (Baseline)',
      item_title: 'Domain .com (ALTERNATIF pengganti .my.id)',
      harga_satuan: 149000,
      keterangan: 'Estimasi tahun pertama DomaiNesia ex-PPN.'
    },
    {
      nama: '.com Tarif Normal / Perpanjangan',
      item_title: 'Domain .com — tarif perpanjangan',
      harga_satuan: 235000,
      keterangan: 'Tarif perpanjangan tahunan standar domain .com (ex-PPN).'
    }
  ],
  E5: [
    {
      nama: 'Akun Developer $25 × Rp18.400 (Baseline)',
      harga_satuan: 460000,
      keterangan: 'Biaya registrasi resmi Google Play Console sekali bayar seumur hidup.'
    },
    {
      nama: 'Cadangan Kurs $25 × Rp19.500',
      harga_satuan: 487500,
      keterangan: 'Skenario konservatif jika kurs kartu kredit/USD naik.'
    }
  ],
  E6: [
    {
      nama: 'Individual/Org $99/thn × Rp18.400 (Baseline)',
      harga_satuan: 1821600,
      keterangan: 'Keanggotaan tahunan standar Apple Developer Program.'
    },
    {
      nama: 'Enterprise Program $299/thn × Rp18.400',
      harga_satuan: 5501600,
      keterangan: 'Khusus distribusi internal perusahaan skala besar.'
    }
  ]
};

export function getVariantsForItem(kode: string, opsiHosting: HostingOption[]): ItemVariant[] {
  if (kode === 'A2') {
    return opsiHosting.map((h) => ({
      nama: h.nama,
      item_title: h.nama,
      harga_satuan: h.harga_per_bulan,
      keterangan: `${h.jenis} — ${h.spesifikasi}. ${h.catatan}`,
      sumber: h.sumber
    }));
  }
  return ITEM_VARIANTS_BY_CODE[kode] ? structuredClone(ITEM_VARIANTS_BY_CODE[kode]) : [];
}

export const DEFAULT_DATA: RabState = {
  meta: {
    judul: 'RAB RewangOS 2027',
    periode: 'Januari–Desember 2027',
    status: 'DRAF — belum disetujui founder',
    catatan_status: 'Item inti Aktif hanya sebagai baseline perhitungan, bukan persetujuan belanja.',
    harga_referensi_dicek: '7 Desember 2026',
    sumber: 'RAB_RewangOS_2027_interaktif__2.xlsx'
  },
  pengaturan: {
    catatan_kurs:
      'Mengubah kurs TIDAK mengubah otomatis harga satuan yang sudah dikonversi ke Rupiah — perbarui harga satuan secara manual bila kurs berubah.',
    contingency: 0.1,
    kurs_usd_idr: 18400,
    ppn: 0.11
  },
  hosting_terpilih: 'Biznet Gio Cloud VM 2C/4GB',
  hosting_override: null,
  catatan: [
    'Harga vendor vs estimasi: baris bertanda Vendor (harga publik) berasal dari asumsi dan catatan sumber pada file unggahan. Baris estimasi internal bukan penawaran vendor. Gunakan sebagai angka perencanaan, bukan harga final yang sudah dikunci. Minta penawaran aktual sebelum komitmen pembelian atau kontrak.',
    'Fee Midtrans: nilai awal A6 Rp1.994.880/tahun adalah angka dari model Biaya Transaksi dalam file sumber dengan skenario dasar 100 transaksi/bulan. Edit harga satuan A6 ketika asumsi transaksi atau komposisi metode bayar berubah.',
    'Domain .my.id dan .com: E4 (.com) adalah alternatif pengganti A3 (.my.id). Keduanya tidak perlu diaktifkan bersamaan kecuali memang ingin memiliki dua domain.',
    'Opsi OTP: E1 Twilio, E2 FlowKirim Official, dan E3 biaya pesan Meta adalah jalur/komponen opsi OTP yang tidak otomatis harus diambil bersamaan. Aktifkan hanya konfigurasi OTP yang dipilih setelah tarif dan kebutuhan dikonfirmasi.',
    'Pajak: PPN dihitung hanya untuk item dengan kolom PPN = Ya. Dalam data awal, A3 (.my.id) dan E4 (.com) ditandai Ya. Periksa kembali perlakuan pajak saat pembayaran sebenarnya.',
    'Harga USD ke Rupiah: harga Supabase, Vercel, Google Play, dan Apple Developer diinput dalam Rupiah sesuai kurs asumsi file sumber sebesar Rp18.400/USD. Mengubah kurs di Pengaturan tidak mengubah otomatis harga satuan yang sudah terkonversi.',
    'Harga hosting di atas hanya biaya hosting dasar. Untuk VPS/Cloud VM, biaya dan pekerjaan setup server, security, backup, SSL, monitoring, serta pajak/add-on belum tentu termasuk. Database, autentikasi, dan storage RewangOS tetap menggunakan Supabase kecuali arsitektur diubah.',
    'Harga referensi dicek 7 Desember 2026. Harga, promo, pajak, region, serta add-on dapat berubah; buka tautan sumber sebelum pembelian.'
  ],
  opsi_hosting: [
    {
      catatan: 'Paling praktis untuk deploy React/Vite; minim urus server. Pajak dan penggunaan di atas kredit perlu dicek.',
      harga_per_bulan: 368000,
      harga_usd: 20,
      jenis: 'PaaS / managed frontend',
      nama: 'Vercel Pro',
      pola_biaya: 'Fixed base + usage overage',
      spesifikasi: '1 paid deploying seat; $20/month with $20 usage credit; overage may apply',
      sumber: 'https://vercel.com/pricing'
    },
    {
      catatan: 'Biaya dasar rendah; server dikelola sendiri (OS, Nginx, firewall, SSL, backup, monitoring).',
      harga_per_bulan: 139000,
      harga_usd: null,
      jenis: 'VPS',
      nama: 'Biznet VPS NEO Lite 2C/4GB',
      pola_biaya: 'Bulanan',
      spesifikasi: '2 Core, 4 GB RAM, 60 GB SSD',
      sumber: 'https://www.biznetgio.com/en/pricelist'
    },
    {
      catatan: 'Pilihan VPS dengan NVMe; tetap perlu pengelolaan server dan biaya add-on bila dipakai.',
      harga_per_bulan: 559000,
      harga_usd: null,
      jenis: 'VPS NVMe',
      nama: 'Biznet VPS NEO Lite Pro 2C/4GB',
      pola_biaya: 'Bulanan',
      spesifikasi: '2 Core, 4 GB RAM, 60 GB NVMe',
      sumber: 'https://www.biznetgio.com/en/pricelist'
    },
    {
      catatan: 'Cloud server dengan resource fleksibel; biaya tambahan dapat berlaku untuk resource / layanan ekstra.',
      harga_per_bulan: 359000,
      harga_usd: null,
      jenis: 'Cloud VM',
      nama: 'Biznet Gio Cloud VM 2C/4GB',
      pola_biaya: 'Bulanan',
      spesifikasi: '2 Core, 4 GB RAM, 60 GB storage',
      sumber: 'https://www.biznetgio.com/en/pricelist'
    },
    {
      catatan: 'Basic Droplet; harga USD dikonversi memakai kurs Pengaturan. Pajak dan opsi tambahan perlu dicek.',
      harga_per_bulan: 441600,
      harga_usd: 24,
      jenis: 'Cloud VM',
      nama: 'DigitalOcean Droplet 2vCPU/4GB',
      pola_biaya: 'Bulanan (USD)',
      spesifikasi: '2 vCPU, 4 GiB RAM, 80 GB SSD; 4,000 GiB transfer',
      sumber: 'https://www.digitalocean.com/pricing/droplets'
    },
    {
      catatan: 'Paket Linux/Unix; harga USD dikonversi memakai kurs Pengaturan. Snapshot, transfer ekstra, dan pajak perlu dicek.',
      harga_per_bulan: 441600,
      harga_usd: 24,
      jenis: 'Cloud VM',
      nama: 'AWS Lightsail Linux 2vCPU/4GB',
      pola_biaya: 'Bulanan (USD)',
      spesifikasi: '2 vCPU, 4 GB RAM, 80 GB SSD; 4 TB transfer',
      sumber: 'https://aws.amazon.com/lightsail/pricing/'
    },
    {
      catatan: 'Harga normal Rp118.900/bln; promo Rp95.120/bln. Server dikelola sendiri (OS, Nginx, firewall, SSL, backup, monitoring). Lokasi Jakarta tersedia.',
      harga_per_bulan: 118900,
      harga_usd: null,
      jenis: 'VPS',
      nama: 'Helipod VPS B 2C/4GB',
      pola_biaya: 'Bulanan',
      spesifikasi: '2 vCPU, 4 GB RAM, 60 GB SSD; 1,5 TB bandwidth',
      sumber: 'https://helipod.io/en/pricing'
    },
    {
      catatan: 'Harga Rp270.000/bln (siklus 1 bulan; Rp243.000/bln setara siklus 1 tahun). Server dikelola sendiri; domain RewangOS sudah di DomaiNesia, DNS satu tempat.',
      harga_per_bulan: 270000,
      harga_usd: null,
      jenis: 'VPS NVMe',
      nama: 'DomaiNesia Cloud VPS Lite 4GB',
      pola_biaya: 'Bulanan',
      spesifikasi: '3 Core, 4 GB RAM, 60 GB SSD NVMe',
      sumber: 'https://www.domainesia.com/cloud-vps-lite/?os=Ubuntu 24.04&package=lite-4gb'
    },
    {
      catatan: 'Harga Rp270.000/bln; setara Rp237.600/bln bila siklus 12 bulan (diskon 12%). VPS Nevacloud yang sudah ada bisa jadi kandidat, tapi speknya (RAM/Docker) perlu dicek dulu.',
      harga_per_bulan: 270000,
      harga_usd: null,
      jenis: 'VPS NVMe',
      nama: 'Nevacloud Nevalite 4GB',
      pola_biaya: 'Bulanan',
      spesifikasi: '3 Core, 4 GB RAM, 60 GB SSD NVMe',
      sumber: 'https://nevacloud.com/harga/'
    }
  ],
  items: [
    {
      id: 'A1',
      basis_harga: 'Vendor (harga publik)',
      harga_satuan: 460000,
      item: 'Supabase Pro (upgrade dari Free)',
      kategori: 'Infrastruktur & Platform',
      kelompok: 'Inti',
      keterangan: 'Backend saat ini: project dwpasfqouausborhsdpd (Singapura, Nano, paket Free). Pro menghilangkan pause, DB 8 GB, storage 100 GB, egress 250 GB, 100 rb MAU. Harga $25/bln x kurs asumsi.',
      kode: 'A1',
      pola_biaya: 'Berulang',
      ppn: 'Tidak',
      satuan: 'bulan',
      status: 'Nonaktif',
      sumber: 'Harga publik Supabase Pro $25/bln. Harga satuan diinput Rp460.000 (USD25 x kurs Rp18.400).',
      url_sumber: 'https://makerkit.dev/blog/saas/supabase-pricing',
      varian_terpilih: 'Pro ($25/bln · Baseline)',
      volume: 12
    },
    {
      id: 'A2',
      basis_harga: 'Vendor (harga publik)',
      harga_satuan: 359000,
      is_hosting: true,
      item: 'Biznet Gio Cloud VM 2C/4GB',
      kategori: 'Infrastruktur & Platform',
      kelompok: 'Inti',
      keterangan: 'Cloud VM Biznet Gio NEO Virtual Compute: 2 Core, 4 GB RAM, 60 GB. Periksa biaya resource tambahan.',
      kode: 'A2',
      pola_biaya: 'Berulang',
      ppn: 'Tidak',
      satuan: 'bulan',
      status: 'Aktif',
      sumber: 'Biznet Gio NEO Virtual Compute SM4.2: 2 Core / 4 GB / 60 GB; harga pada daftar resmi.',
      url_sumber: 'https://www.biznetgio.com/en/pricelist',
      varian_terpilih: 'Biznet Gio Cloud VM 2C/4GB',
      volume: 12
    },
    {
      id: 'A3',
      basis_harga: 'Vendor (harga publik)',
      harga_satuan: 9900,
      item: 'Domain rewang.my.id — tahun pertama',
      kategori: 'Infrastruktur & Platform',
      kelompok: 'Inti',
      keterangan: 'Domain final BELUM diputuskan founder. Opsi termurah yang sudah dicek: rewang.my.id Rp9.900 tahun pertama (perpanjang Rp35.000/thn; 3 thn Rp79.900 ex-PPN). Subdomain rewang.cosmiclabs.web.id tetap Rp0 sebagai alternatif tanpa beli.',
      kode: 'A3',
      pola_biaya: 'Sekali bayar',
      ppn: 'Ya',
      satuan: 'tahun',
      status: 'Aktif',
      sumber: "DomaiNesia, dicek Des 2026, ex-PPN. Nama persis 'rewang.my.id' adalah contoh dari opsi yang pernah dicek; ketersediaan cek ulang saat checkout.",
      url_sumber: 'https://pujianto.id/blog/cara-beli-domain-2026/',
      varian_terpilih: '.my.id Tahun 1 (Promo · Baseline)',
      volume: 1
    },
    {
      id: 'A4',
      basis_harga: 'Vendor (harga publik)',
      harga_satuan: 35000,
      item: 'FlowKirim Basic (OTP WhatsApp)',
      kategori: 'Infrastruktur & Platform',
      kelompok: 'Inti',
      keterangan: 'Upgrade dari Free (100 pesan/bln, watermark, token kedaluwarsa) ke Basic: 3.000 pesan/bln, tanpa watermark, token tanpa kedaluwarsa. OTP WA adalah jalur login utama RewangOS.',
      kode: 'A4',
      pola_biaya: 'Berulang',
      ppn: 'Tidak',
      satuan: 'bulan',
      status: 'Aktif',
      sumber: 'Harga publik FlowKirim Basic Rp35.000/bln (flowkirim.com/harga). Alternatif tetap Free = Rp0 bila volume OTP < 100/bln.',
      url_sumber: 'https://flowkirim.com/harga',
      varian_terpilih: 'FlowKirim Basic (3.000 pesan/bln · Baseline)',
      volume: 12
    },
    {
      id: 'A5',
      basis_harga: 'Estimasi internal',
      harga_satuan: 50000,
      item: 'Nomor WA khusus bisnis + paket data/pulsa',
      kategori: 'Infrastruktur & Platform',
      kelompok: 'Inti',
      keterangan: 'ESTIMASI. Nomor pengirim OTP saat ini masih memakai nomor pekerja — perlu nomor khusus project agar login OTP tidak tercampur akun pekerja.',
      kode: 'A5',
      pola_biaya: 'Berulang',
      ppn: 'Tidak',
      satuan: 'bulan',
      status: 'Aktif',
      sumber: 'ESTIMASI internal — bukan tarif vendor. Ubah sesuai paket operator yang dipilih.',
      url_sumber: '',
      varian_terpilih: 'by.U / Paket Reguler 10GB (Baseline)',
      volume: 12
    },
    {
      id: 'A6',
      basis_harga: 'Model skenario',
      harga_satuan: 1994880,
      item: 'Fee transaksi Midtrans (VARIABEL)',
      kategori: 'Infrastruktur & Platform',
      kelompok: 'Inti',
      keterangan: 'Bukan biaya tetap: hanya timbul per transaksi sukses. Nilai awal adalah total 1 tahun pada skenario dasar 100 trx/bln (campuran GoPay/QRIS/VA) dari file sumber. Harga satuan dapat diedit manual.',
      kode: 'A6',
      pola_biaya: 'Variabel',
      ppn: 'Tidak',
      satuan: 'tahun',
      status: 'Aktif',
      sumber: 'Nilai awal Rp1.994.880/tahun mengikuti sheet Biaya Transaksi pada file sumber. Perbarui harga manual bila asumsi transaksi berubah.',
      url_sumber: 'https://midtrans.com/pricing',
      varian_terpilih: 'Campuran GoPay/QRIS/VA (Baseline Excel)',
      volume: 1
    },
    {
      id: 'B1',
      basis_harga: 'Estimasi jasa',
      harga_satuan: 7500000,
      item: 'Penyelesaian admin dashboard Fase 1 — develop backend dan frontend',
      kategori: 'Pengembangan',
      kelompok: 'Inti',
      keterangan: 'Develop backend dan frontend admin dashboard Fase 1: pencarian pembeli, moderasi ulasan, cari/filter pekerja — kesenjangan utama dari plan dashboard admin 4 Des 2026. [ESTIMASI]',
      kode: 'B1',
      pola_biaya: 'Sekali bayar',
      ppn: 'Tidak',
      satuan: 'paket',
      status: 'Aktif',
      sumber: 'ESTIMASI jasa pengembangan — bukan penawaran vendor. Urutan fase menunggu keputusan founder.',
      url_sumber: '',
      varian_terpilih: 'Freelancer Senior / Tim Kecil (Baseline)',
      volume: 1
    },
    {
      id: 'B2',
      basis_harga: 'Estimasi jasa',
      harga_satuan: 2500000,
      item: 'Go-live Midtrans production + uji bayar end-to-end',
      kategori: 'Pengembangan',
      kelompok: 'Inti',
      keterangan: 'Aktivasi production (legalitas/KYC merchant), ganti key sandbox ke production, uji alur bayar sampai kembali ke /akun. Callback finish/unfinish/error sudah diperbaiki 7 Des 2026. [ESTIMASI]',
      kode: 'B2',
      pola_biaya: 'Sekali bayar',
      ppn: 'Tidak',
      satuan: 'paket',
      status: 'Aktif',
      sumber: 'ESTIMASI jasa — belum termasuk syarat legalitas yang mungkin diminta Midtrans.',
      url_sumber: '',
      varian_terpilih: 'Freelancer Integrasi + E2E (Baseline)',
      volume: 1
    },
    {
      id: 'B3',
      basis_harga: 'Estimasi jasa',
      harga_satuan: 3000000,
      item: 'Uji & perbaikan UX mobile + aksesibilitas',
      kategori: 'Pengembangan',
      kelompok: 'Inti',
      keterangan: 'Cek tampilan HP 390px, animasi daftar pekerja + reduce-motion, wizard & timeline klaim — item yang tercatat belum terverifikasi. [ESTIMASI]',
      kode: 'B3',
      pola_biaya: 'Sekali bayar',
      ppn: 'Tidak',
      satuan: 'paket',
      status: 'Aktif',
      sumber: 'ESTIMASI jasa pengembangan/QA.',
      url_sumber: '',
      varian_terpilih: 'QA Mobile + Timeline Klaim (Baseline)',
      volume: 1
    },
    {
      id: 'B4',
      basis_harga: 'Estimasi jasa',
      harga_satuan: 4000000,
      item: 'Fitur peta lokasi pekerja (Leaflet)',
      kategori: 'Pengembangan',
      kelompok: 'Inti',
      keterangan: 'Leaflet sudah pernah ditambah sebagai dependensi lalu dihapus karena belum dipakai. Biaya ini adalah jasa integrasinya; library Leaflet sendiri gratis/open-source. [ESTIMASI]',
      kode: 'B4',
      pola_biaya: 'Sekali bayar',
      ppn: 'Tidak',
      satuan: 'paket',
      status: 'Aktif',
      sumber: 'ESTIMASI jasa — keputusan fitur peta belum diambil founder.',
      url_sumber: '',
      varian_terpilih: 'Peta Interaktif + Filter Radius (Baseline)',
      volume: 1
    },
    {
      id: 'B5',
      basis_harga: 'Estimasi jasa',
      harga_satuan: 2000000,
      item: 'UI penautan nomor user lama (OTP link mode)',
      kategori: 'Pengembangan',
      kelompok: 'Inti',
      keterangan: 'Backend verify-otp sudah punya mode link; UI di dashboard user belum dibuat. [ESTIMASI]',
      kode: 'B5',
      pola_biaya: 'Sekali bayar',
      ppn: 'Tidak',
      satuan: 'paket',
      status: 'Aktif',
      sumber: 'ESTIMASI jasa pengembangan.',
      url_sumber: '',
      varian_terpilih: 'UI Dashboard + Error Handling (Baseline)',
      volume: 1
    },
    {
      id: 'C1',
      basis_harga: 'Estimasi internal',
      harga_satuan: 1500000,
      item: 'Admin / customer service operasional',
      kategori: 'Operasional & Konten',
      kelompok: 'Inti',
      keterangan: 'Menjawab buyer & pekerja, tindak lanjut klaim garansi, kelola transaksi. Part-time, ESTIMASI per bulan. [ESTIMASI]',
      kode: 'C1',
      pola_biaya: 'Berulang',
      ppn: 'Tidak',
      satuan: 'bulan',
      status: 'Aktif',
      sumber: 'ESTIMASI internal COSMICLABS — sesuaikan dengan skema honor nyata.',
      url_sumber: '',
      varian_terpilih: 'Part-time Admin/CS Solo (Baseline)',
      volume: 12
    },
    {
      id: 'C2',
      basis_harga: 'Estimasi internal',
      harga_satuan: 500000,
      item: 'Moderasi & verifikasi pekerja baru',
      kategori: 'Operasional & Konten',
      kelompok: 'Inti',
      keterangan: 'Verifikasi pendaftar pekerja, pencatatan izin tampil, cek foto/profil. ESTIMASI per bulan. [ESTIMASI]',
      kode: 'C2',
      pola_biaya: 'Berulang',
      ppn: 'Tidak',
      satuan: 'bulan',
      status: 'Aktif',
      sumber: 'ESTIMASI internal COSMICLABS — sesuaikan dengan skema honor nyata.',
      url_sumber: '',
      varian_terpilih: 'Honor Moderasi Standar (Baseline)',
      volume: 12
    },
    {
      id: 'C3',
      basis_harga: 'Estimasi internal',
      harga_satuan: 750000,
      item: 'Konten & materi promosi',
      kategori: 'Operasional & Konten',
      kelompok: 'Inti',
      keterangan: 'Desain + copy untuk halaman/landing dan kanal promosi. ESTIMASI per bulan, tanpa belanja iklan (iklan di Seksi D). [ESTIMASI]',
      kode: 'C3',
      pola_biaya: 'Berulang',
      ppn: 'Tidak',
      satuan: 'bulan',
      status: 'Aktif',
      sumber: 'ESTIMASI internal COSMICLABS — sesuaikan dengan skema honor nyata.',
      url_sumber: '',
      varian_terpilih: 'Desain + Copy Bulanan (Baseline)',
      volume: 12
    },
    {
      id: 'C4',
      basis_harga: 'Estimasi internal',
      harga_satuan: 1500000,
      item: 'Dokumentasi & SOP',
      kategori: 'Operasional & Konten',
      kelompok: 'Inti',
      keterangan: 'SOP verifikasi pekerja, penanganan klaim, panduan admin. Satu paket awal tahun. [ESTIMASI]',
      kode: 'C4',
      pola_biaya: 'Sekali bayar',
      ppn: 'Tidak',
      satuan: 'paket',
      status: 'Aktif',
      sumber: 'ESTIMASI internal COSMICLABS — sesuaikan dengan skema honor nyata.',
      url_sumber: '',
      varian_terpilih: 'Paket SOP Operasional & Klaim (Baseline)',
      volume: 1
    },
    {
      id: 'D1',
      basis_harga: 'Estimasi internal',
      harga_satuan: 1000000,
      item: 'Uji iklan digital (Meta / Google)',
      kategori: 'Pemasaran & Akuisisi',
      kelompok: 'Inti',
      keterangan: 'Tes akuisisi buyer & pekerja di Solo Raya. ESTIMASI plafon per bulan — bukan komitmen; hentikan bila tidak efektif. [ESTIMASI]',
      kode: 'D1',
      pola_biaya: 'Berulang',
      ppn: 'Tidak',
      satuan: 'bulan',
      status: 'Aktif',
      sumber: 'ESTIMASI internal — perlu OK founder sebelum dibelanjakan.',
      url_sumber: '',
      varian_terpilih: 'Plafon Uji Solo Raya (Baseline)',
      volume: 12
    },
    {
      id: 'D2',
      basis_harga: 'Estimasi internal',
      harga_satuan: 750000,
      item: 'Aktivasi offline & komunitas',
      kategori: 'Pemasaran & Akuisisi',
      kelompok: 'Inti',
      keterangan: 'Banner/brosur dan kehadiran di kegiatan hajatan/komunitas. 4 kegiatan x Rp750.000. [ESTIMASI]',
      kode: 'D2',
      pola_biaya: 'Sekali bayar',
      ppn: 'Tidak',
      satuan: 'kegiatan',
      status: 'Aktif',
      sumber: 'ESTIMASI internal — perlu OK founder sebelum dibelanjakan.',
      url_sumber: '',
      varian_terpilih: 'Standar Komunitas/Hajatan (Baseline)',
      volume: 4
    },
    {
      id: 'D3',
      basis_harga: 'Estimasi internal',
      harga_satuan: 3000000,
      item: 'Insentif / promo kredit perdana',
      kategori: 'Pemasaran & Akuisisi',
      kelompok: 'Inti',
      keterangan: 'Cadangan promo untuk pembeli pertama (mis. diskon paket kredit). Nilai cadangan, bukan harga vendor. [ESTIMASI]',
      kode: 'D3',
      pola_biaya: 'Sekali bayar',
      ppn: 'Tidak',
      satuan: 'paket',
      status: 'Aktif',
      sumber: 'ESTIMASI internal — perlu OK founder sebelum dibelanjakan.',
      url_sumber: '',
      varian_terpilih: 'Cadangan Promo Perdana (Baseline)',
      volume: 1
    },
    {
      id: 'E1',
      basis_harga: 'Estimasi vendor / perlu konfirmasi',
      harga_satuan: 982.56,
      item: 'Upgrade OTP ke Twilio Verify',
      kategori: 'Opsional',
      kelompok: 'Opsional',
      keterangan: 'ESTIMASI untuk 1.000 verifikasi sukses: ($0,05 + channel WhatsApp ±$0,0034) x kurs. Jalur upgrade masa depan bila FlowKirim tidak cukup; tarif channel Indonesia harus dikonfirmasi sebelum dipakai.',
      kode: 'E1',
      pola_biaya: 'Variabel',
      ppn: 'Tidak',
      satuan: 'verifikasi',
      status: 'Nonaktif',
      sumber: 'Acuan file sumber: ($0,05 + $0,0034) x kurs Rp18.400. Tarif Indonesia perlu dikonfirmasi.',
      url_sumber: 'https://www.authgear.com/post/twilio-verify-pricing-and-alternatives/',
      varian_terpilih: 'Twilio WhatsApp (Acuan Awal · Baseline)',
      volume: 1000
    },
    {
      id: 'E2',
      basis_harga: 'Vendor (harga publik)',
      harga_satuan: 175000,
      item: 'FlowKirim WhatsApp Official (Meta Cloud API)',
      kategori: 'Opsional',
      kelompok: 'Opsional',
      keterangan: 'Langganan software Rp175.000/bln — nomor resmi + broadcast anti-banned. BELUM termasuk biaya pesan Meta (baris E3).',
      kode: 'E2',
      pola_biaya: 'Berulang',
      ppn: 'Tidak',
      satuan: 'bulan',
      status: 'Nonaktif',
      sumber: 'Harga publik FlowKirim Official menurut file sumber. Butuh akun Meta Business + metode pembayaran ke Meta.',
      url_sumber: 'https://flowkirim.com/docs/panduan-whatsapp-official-meta-cloud-api.pdf',
      varian_terpilih: 'FlowKirim Official (Baseline)',
      volume: 12
    },
    {
      id: 'E3',
      basis_harga: 'Estimasi tarif pesan',
      harga_satuan: 356.65,
      item: 'Biaya pesan Meta — Authentication/OTP (estimasi 1.000 pesan)',
      kategori: 'Opsional',
      kelompok: 'Opsional',
      keterangan: 'Ditagih Meta langsung: Rp356,65/pesan terkirim untuk OTP ke nomor Indonesia (rate card 1 Okt 2026). Volume contoh 1.000 pesan; aktual mengikuti pemakaian.',
      kode: 'E3',
      pola_biaya: 'Variabel',
      ppn: 'Tidak',
      satuan: 'pesan',
      status: 'Nonaktif',
      sumber: 'Tarif dan volume contoh berasal dari file sumber; aktual mengikuti pemakaian.',
      url_sumber: 'https://flowkirim.com/docs/panduan-whatsapp-official-meta-cloud-api.pdf',
      varian_terpilih: 'Domestik Indonesia 2026 (Baseline)',
      volume: 1000
    },
    {
      id: 'E4',
      basis_harga: 'Vendor (harga publik)',
      harga_satuan: 149000,
      item: 'Domain .com (ALTERNATIF pengganti .my.id)',
      kategori: 'Opsional',
      kelompok: 'Opsional',
      keterangan: 'Rp149.000 tahun pertama, perpanjang Rp235.000/thn, ex-PPN. Ini alternatif dari A3 — jangan aktifkan keduanya kecuali memang membeli dua domain.',
      kode: 'E4',
      pola_biaya: 'Sekali bayar',
      ppn: 'Ya',
      satuan: 'tahun',
      status: 'Nonaktif',
      sumber: 'DomaiNesia, dicek Des 2026. Alternatif saja dari A3.',
      url_sumber: 'https://pujianto.id/blog/cara-beli-domain-2026/',
      varian_terpilih: '.com Tahun 1 Standar (Baseline)',
      volume: 1
    },
    {
      id: 'E5',
      basis_harga: 'Vendor (harga publik)',
      harga_satuan: 460000,
      item: 'Google Play Console (bila jadi aplikasi Android)',
      kategori: 'Opsional',
      kelompok: 'Opsional',
      keterangan: '$25 sekali bayar per akun developer. Relevan hanya bila RewangOS dirilis sebagai aplikasi Android (saat ini PWA/web). Harga $25 x kurs asumsi.',
      kode: 'E5',
      pola_biaya: 'Sekali bayar',
      ppn: 'Tidak',
      satuan: 'akun',
      status: 'Nonaktif',
      sumber: 'Harga publik Google Play Console $25 sekali bayar.',
      url_sumber: 'https://www.testerscommunity.com/blog/google-play-developer-account-guide',
      varian_terpilih: 'Akun Developer $25 × Rp18.400 (Baseline)',
      volume: 1
    },
    {
      id: 'E6',
      basis_harga: 'Vendor (harga publik)',
      harga_satuan: 1821600,
      item: 'Apple Developer Program (bila rilis iOS)',
      kategori: 'Opsional',
      kelompok: 'Opsional',
      keterangan: '$99/tahun. Relevan hanya bila rilis iOS. Harga $99 x kurs asumsi.',
      kode: 'E6',
      pola_biaya: 'Berulang',
      ppn: 'Tidak',
      satuan: 'tahun',
      status: 'Nonaktif',
      sumber: 'Harga publik Apple Developer Program $99/tahun.',
      url_sumber: 'https://appledaily.com/app-publishing-cost-google-play-apple-store/',
      varian_terpilih: 'Individual/Org $99/thn × Rp18.400 (Baseline)',
      volume: 1
    }
  ]
};
