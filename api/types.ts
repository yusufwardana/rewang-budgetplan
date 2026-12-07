// NOTE (Vercel fix): self-contained copy for the serverless entry point.
// Vercel compiles api/*.ts but does not bundle files outside api/, so the API must not
// import outside api/. Keep in sync with the matching file under src/.
export type ItemStatus = 'Aktif' | 'Nonaktif';
export type ItemKelompok = 'Inti' | 'Opsional';
export type ItemPpn = 'Ya' | 'Tidak';
export type CategoryName =
  | 'Infrastruktur & Platform'
  | 'Pengembangan'
  | 'Operasional & Konten'
  | 'Pemasaran & Akuisisi'
  | 'Opsional';

export interface ItemVariant {
  nama: string;
  harga_satuan: number;
  item_title?: string;
  keterangan?: string;
  sumber?: string;
  ppn?: ItemPpn;
}

export interface RabItem {
  id: string;
  kode: string;
  status: ItemStatus;
  kategori: CategoryName;
  item: string;
  keterangan: string;
  volume: number;
  satuan: string;
  harga_satuan: number;
  kelompok: ItemKelompok;
  pola_biaya: string;
  basis_harga: string;
  sumber: string;
  url_sumber: string;
  ppn: ItemPpn;
  is_hosting?: boolean;
  varian_terpilih?: string;
  opsi_varian?: ItemVariant[];
}

export interface HostingOption {
  nama: string;
  jenis: string;
  spesifikasi: string;
  harga_per_bulan: number;
  harga_usd: number | null;
  pola_biaya: string;
  catatan: string;
  sumber: string;
}

export interface RabSettings {
  ppn: number;
  contingency: number;
  kurs_usd_idr: number;
  catatan_kurs: string;
}

export interface RabMeta {
  judul: string;
  periode: string;
  status: string;
  catatan_status: string;
  harga_referensi_dicek: string;
  sumber: string;
}

export interface RabState {
  meta: RabMeta;
  pengaturan: RabSettings;
  hosting_terpilih?: string;
  hosting_override?: number | null;
  opsi_hosting: HostingOption[];
  catatan: string[];
  items: RabItem[];
}
