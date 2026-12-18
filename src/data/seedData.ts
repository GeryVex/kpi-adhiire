import type {
  DivisionTemplate,
  EmployeeRecord,
  IndicatorEntry,
  PlacementCurrency,
  PlacementDealItem,
  PlacementLineOfBusiness,
  PriorYearRenewalItem,
  Quarter,
  QuarterlyAssessment,
  WorkLogItem,
} from '../types/kpi.ts';
import { QUARTERS, recalculateAssessment } from '../utils/kpiEngine.ts';

export const DEFAULT_YEAR = 2027;

export const SEED_DIVISIONS: DivisionTemplate[] = [
  {
    id: 'div_placement',
    name: 'Placement',
    code: 'PLC',
    description:
      'Penempatan risiko reasuransi, pencapaian brokerage income, hit ratio placement & renewal, serta relasi ceding company dan reinsurer.',
    indicators: [
      {
        id: 'plc_1',
        no: 1,
        name: 'Tingkat kehadiran, ketepatan waktu masuk dan pulang kerja, kepatuhan terhadap jam kerja',
        weight: 20,
        targetDescription: '≥ 95% kehadiran per bulan',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 95,
        unit: '%',
        ownerRole: 'hr',
        lockReason: 'Dikunci: diisi oleh HR berdasarkan rekap sistem absensi bulanan.',
      },
      {
        id: 'plc_2',
        no: 2,
        name: 'Business Result: Brokerage Income Realization, Placement Hit Ratio, Renewal Hit Ratio, & Capacity Fulfillment',
        weight: 40,
        targetDescription:
          '4 sub-indikator berbobot total 40%: Brokerage Income ≥ 90% (15%), Placement Hit Ratio ≥ 75% (10%), Renewal Hit Ratio ≥ 85% (8%), Capacity Fulfillment ≥ 90% (7%).',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 100,
        unit: '%',
        ownerRole: 'employee',
        subIndicators: [
          'Brokerage Income Realization',
          'Placement Hit Ratio',
          'Renewal Hit Ratio',
          'Capacity Fulfillment',
        ],
        subIndicatorSpecs: [
          {
            name: 'Brokerage Income Realization',
            weight: 15,
            targetDescription:
              'Total Actual Brokerage Income ÷ Total Target Brokerage Income ≥ 90%',
            direction: 'higher_is_better',
            defaultTargetValue: 90,
            unit: '%',
          },
          {
            name: 'Placement Hit Ratio',
            weight: 10,
            targetDescription:
              'Jumlah akun berstatus Bound ÷ Total akun placement pada kuartal ≥ 75%',
            direction: 'higher_is_better',
            defaultTargetValue: 75,
            unit: '%',
          },
          {
            name: 'Renewal Hit Ratio',
            weight: 8,
            targetDescription:
              'Akun Renewal Bound tahun berjalan ÷ Daftar Akun Renewal Tahun Lalu (2025) ≥ 85%',
            direction: 'higher_is_better',
            defaultTargetValue: 85,
            unit: '%',
          },
          {
            name: 'Capacity Fulfillment',
            weight: 7,
            targetDescription:
              'Total Placed Capacity (%) ÷ Total Requested Capacity (%) ≥ 90%',
            direction: 'higher_is_better',
            defaultTargetValue: 90,
            unit: '%',
          },
        ],
        objectiveGuidance:
          'Karyawan menginput setiap akun ke tabel bukti Placement (14 kolom); Renewal Hit Ratio otomatis dibandingkan terhadap baseline Renewal Tahun Lalu (2025) dan seluruh data siap diunduh ke Excel.',
      },
      {
        id: 'plc_3',
        no: 3,
        name: 'Pencapaian Perusahaan',
        weight: 10,
        targetDescription: '≥ 90% target output perusahaan tercapai',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 90,
        unit: '%',
        ownerRole: 'manager',
        lockReason: 'Dikunci: diisi oleh Atasan sesuai realisasi target perusahaan triwulanan.',
      },
      {
        id: 'plc_4',
        no: 4,
        name: 'Menjalankan pekerjaan sesuai prosedur perusahaan dan etika profesional termasuk Ketepatan dan kelengkapan dokumen placement',
        weight: 15,
        targetDescription: '100% lengkap & sesuai deadline',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 100,
        unit: '%',
        ownerRole: 'manager',
        lockReason: 'Dikunci: dinilai Atasan berbasis kepatuhan SOP & kelengkapan berkas placement.',
        objectiveGuidance:
          'Agar objektif: mulai dari 100%, kurangi 10% per keterlambatan dokumen placement atau temuan pelanggaran SOP.',
      },
      {
        id: 'plc_5',
        no: 5,
        name: 'Kemampuan bekerja sama antar divisi dan berkomunikasi efektif - Attitude, team work and Responsibility',
        weight: 5,
        targetDescription: 'Penilaian atasan berbasis bukti kolaborasi lintas divisi',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 4,
        unit: 'kriteria',
        ownerRole: 'manager',
        lockReason: 'Dikunci: dinilai Atasan menggunakan 4 kriteria kolaborasi objektif.',
        objectiveGuidance:
          'Gunakan checklist bukti nyata (SLA respon lintas divisi, hadir rapat, nol miskomunikasi) agar tidak subjektif.',
        checklistCriteria: [
          'Respon koordinasi dengan Placement Admin & Claim ≤ 1 hari kerja',
          'Berpartisipasi aktif dalam review mingguan tim placement',
          'Nol eskalasi miskomunikasi internal selama kuartal berjalan',
          'Mendokumentasikan serah terima instruksi slip secara lengkap',
        ],
      },
      {
        id: 'plc_6',
        no: 6,
        name: 'Kemampuan mengembangkan kompetensi dan keahlian secara berkelanjutan sesuai dengan kebutuhan pekerjaan dan ketentuan yang berlaku',
        weight: 5,
        targetDescription: 'Penilaian atasan berbasis aktivitas pengembangan kompetensi',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'kriteria',
        ownerRole: 'manager',
        lockReason: 'Dikunci: dinilai Atasan berdasarkan realisasi pelatihan & sertifikasi.',
        checklistCriteria: [
          'Mengikuti minimal 1 seminar/pelatihan teknis reasuransi per kuartal',
          'Memperbarui pengetahuan regulasi/klausul treaty & facultative',
          'Membagikan ringkasan pembelajaran dalam knowledge sharing internal',
        ],
      },
      {
        id: 'plc_7',
        no: 7,
        name: 'Hubungan dengan ceding company & reinsurer',
        weight: 5,
        targetDescription: 'Feedback positif dari partner',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'kriteria',
        ownerRole: 'manager',
        lockReason: 'Dikunci: dinilai Atasan berbasis feedback partner & catatan kunjungan.',
        objectiveGuidance:
          'Ukur dari jumlah pertemuan ceding/reinsurer, ketepatan negosiasi sebelum inception, dan nol komplain tertulis.',
        checklistCriteria: [
          'Melakukan kunjungan/pertemuan berkala minimal 3 ceding & reinsurer',
          'Memperoleh konfirmasi feedback positif tanpa komplain layanan',
          'Menyelesaikan negosiasi term & kondisi tepat waktu sebelum inception',
        ],
      },
    ],
  },
  {
    id: 'div_placement_admin',
    name: 'Placement Admin',
    code: 'PLC-ADM',
    description:
      'Placement Support: penyusunan Offering Slip & Closing Slip, input data produksi ke sistem, monitoring & follow-up kelengkapan dokumen placement, pengarsipan, penyampaian dokumen, serta kepatuhan SOP.',
    indicators: [
      {
        id: 'pa_1',
        no: 1,
        name: 'Tingkat kehadiran, ketepatan waktu masuk dan pulang kerja, kepatuhan terhadap jam kerja',
        weight: 20,
        targetDescription: '≥ 95% kehadiran per bulan',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 95,
        unit: '%',
        ownerRole: 'hr',
        lockReason: 'Dikunci: diisi oleh HR berdasarkan rekap sistem absensi bulanan.',
      },
      {
        id: 'pa_2',
        no: 2,
        name: 'Pelaksanaan & dukungan administrasi Placement Support (Offering Slip, Closing Slip, input produksi, monitoring kelengkapan dokumen, pengarsipan, penyampaian dokumen, & kepatuhan SOP)',
        weight: 40,
        targetDescription:
          '7 sub-indikator berbobot total 40%: Offering/Closing Slip ≤ 2 hari kerja, Input Produksi ≤ 1 hari kerja, Monitoring ≥ 1x/minggu, Arsip 100%, Penyampaian ≤ 1 hari kerja, Kepatuhan SOP 100%.',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 100,
        unit: '%',
        ownerRole: 'employee',
        subIndicators: [
          'Ketepatan dan kecepatan penyusunan Offering Slip',
          'Ketepatan dan kecepatan penyusunan Closing Slip',
          'Ketepatan dan kecepatan input data produksi ke dalam sistem',
          'Monitoring dan follow-up kelengkapan dokumen placement (Final Slip, Debit Note, Reinsurance & Insurance Confirmation, Renewal List, dan dokumen pendukung lainnya)',
          'Pengarsipan dan dokumentasi dokumen placement secara sistematis',
          'Ketepatan dan kecepatan penyampaian dokumen kepada pihak internal maupun eksternal',
          'Kepatuhan terhadap SOP dan prosedur perusahaan',
        ],
        subIndicatorSpecs: [
          {
            name: 'Ketepatan dan kecepatan penyusunan Offering Slip',
            weight: 7,
            targetDescription:
              'Diselesaikan maksimal 2 hari kerja sejak instruksi dan dokumen lengkap diterima.',
            direction: 'lower_is_better',
            defaultTargetValue: 2,
            unit: 'hari kerja',
          },
          {
            name: 'Ketepatan dan kecepatan penyusunan Closing Slip',
            weight: 7,
            targetDescription:
              'Diselesaikan maksimal 2 hari kerja sejak konfirmasi final placement diterima',
            direction: 'lower_is_better',
            defaultTargetValue: 2,
            unit: 'hari kerja',
          },
          {
            name: 'Ketepatan dan kecepatan input data produksi ke dalam sistem',
            weight: 8,
            targetDescription:
              'Data produksi diinput maksimal 1 hari kerja setelah dokumen/informasi lengkap diterima.',
            direction: 'lower_is_better',
            defaultTargetValue: 1,
            unit: 'hari kerja',
          },
          {
            name: 'Monitoring dan follow-up kelengkapan dokumen placement (Final Slip, Debit Note, Reinsurance & Insurance Confirmation, Renewal List, dan dokumen pendukung lainnya)',
            weight: 7,
            targetDescription:
              'Melakukan monitoring dan follow-up secara berkala, minimal 1 kali setiap minggu, hingga seluruh dokumen placement diterima dan lengkap.',
            direction: 'higher_is_better',
            defaultTargetValue: 1,
            unit: 'kali/minggu',
          },
          {
            name: 'Pengarsipan dan dokumentasi dokumen placement secara sistematis',
            weight: 4,
            targetDescription:
              '100% dokumen placement diarsipkan secara terstruktur, baik softcopy maupun hardcopy (jika diperlukan), dan mudah ditelusuri.',
            direction: 'higher_is_better',
            defaultTargetValue: 100,
            unit: '%',
          },
          {
            name: 'Ketepatan dan kecepatan penyampaian dokumen kepada pihak internal maupun eksternal',
            weight: 4,
            targetDescription:
              'Dokumen disampaikan maksimal 1 hari kerja setelah dokumen selesai diproses atau diterima, sesuai kebutuhan dan instruksi.',
            direction: 'lower_is_better',
            defaultTargetValue: 1,
            unit: 'hari kerja',
          },
          {
            name: 'Kepatuhan terhadap SOP dan prosedur perusahaan',
            weight: 3,
            targetDescription:
              '100% pelaksanaan pekerjaan mengikuti SOP, alur persetujuan, dan ketentuan administrasi perusahaan.',
            direction: 'higher_is_better',
            defaultTargetValue: 100,
            unit: '%',
          },
        ],
        objectiveGuidance:
          'Setiap turunan memiliki bobot & SLA masing-masing (total 40%). Karyawan memilih turunan saat upload bukti kerja agar skor terbobot terhitung otomatis.',
      },
      {
        id: 'pa_3',
        no: 3,
        name: 'Kemampuan bekerja sama antar divisi dan berkomunikasi efektif',
        weight: 15,
        targetDescription: 'Penilaian rekan kerja & atasan berbasis bukti kolaborasi',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 4,
        unit: 'kriteria',
        ownerRole: 'manager',
        lockReason: 'Dikunci: dinilai Atasan berbasis bukti kolaborasi lintas divisi.',
        objectiveGuidance: 'Checklist objektif koordinasi dengan Placement, Accounting, & Finance.',
        checklistCriteria: [
          'Koordinasi aktif dengan tim Placement untuk kelengkapan data underwriting',
          'Konfirmasi status dokumen kepada Accounting & Finance tepat waktu',
          'Penilaian kolaborasi positif dari rekan kerja lintas divisi',
          'Kepatuhan penuh terhadap alur eskalasi bila ada deviasi data',
        ],
      },
      {
        id: 'pa_4',
        no: 4,
        name: 'Jumlah output kerja dibanding waktu yang digunakan',
        weight: 10,
        targetDescription: '≥ 90% target output tercapai',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 90,
        unit: '%',
        ownerRole: 'manager',
        lockReason: 'Dikunci: dinilai oleh Atasan berdasarkan rasio penyelesaian tugas vs waktu kerja.',
      },
      {
        id: 'pa_5',
        no: 5,
        name: 'Kemampuan untuk mengambil peran aktif, menyelesaikan tugas tepat waktu dan berkontribusi terhadap efisiensi proses kerja',
        weight: 15,
        targetDescription: 'Penilaian atasan ; Minimal 1 usulan perbaikan/semester',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 4,
        unit: 'kriteria',
        ownerRole: 'manager',
        lockReason: 'Dikunci: dinilai oleh Atasan berdasarkan bukti efisiensi & ketepatan closing.',
        checklistCriteria: [
          'Menyelesaikan 100% closing & borderaux bulanan sebelum tenggat',
          'Mengajukan minimal 1 usulan perbaikan template atau alur kerja',
          'Menjaga tingkat kesalahan input data produksi di bawah 1%',
          'Berinisiatif membantu backup administrasi saat puncak renewal',
        ],
      },
    ],
  },
  {
    id: 'div_claim',
    name: 'Claim',
    code: 'CLM',
    description:
      'Penanganan & verifikasi klaim reasuransi sesuai SLA, kelengkapan dokumentasi klaim, serta negosiasi settlement dengan reinsurer.',
    indicators: [
      {
        id: 'clm_1',
        no: 1,
        name: 'Tingkat kehadiran, ketepatan waktu masuk dan pulang kerja, kepatuhan terhadap jam kerja',
        weight: 20,
        targetDescription: '≥ 95% kehadiran per bulan',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 95,
        unit: '%',
        ownerRole: 'hr',
        lockReason: 'Dikunci: diisi oleh HR berdasarkan rekap absensi resmi.',
      },
      {
        id: 'clm_2',
        no: 2,
        name: 'Kecepatan & SLA verifikasi dokumen klaim serta penerusan advice/cash call ke reinsurer',
        weight: 35,
        targetDescription: '≤ 5 hari kerja sejak dokumen klaim diterima lengkap',
        inputMode: 'metric',
        direction: 'lower_is_better',
        defaultTargetValue: 5,
        unit: 'hari',
        ownerRole: 'employee',
        subIndicators: [
          'Verifikasi Berkas & Kelengkapan Klaim (≤ 5 hari kerja)',
          'Penerusan Advice / Cash Call ke Reinsurer',
        ],
        objectiveGuidance:
          'Karyawan meng-upload daftar klaim yang diverifikasi, tanggal terima vs diteruskan, dan lampiran cash call advice.',
      },
      {
        id: 'clm_3',
        no: 3,
        name: 'Kelengkapan dokumentasi berkas klaim, akurasi kalkulasi recovery, dan kepatuhan prosedur teknis',
        weight: 15,
        targetDescription: '100% berkas klaim terdokumentasi & akurat sebelum diajukan',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 100,
        unit: '%',
        ownerRole: 'manager',
        lockReason: 'Dikunci: dinilai oleh Atasan berdasarkan review teknis berkas klaim.',
      },
      {
        id: 'clm_4',
        no: 4,
        name: 'Pencapaian Perusahaan',
        weight: 10,
        targetDescription: '≥ 90% target output perusahaan tercapai',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 90,
        unit: '%',
        ownerRole: 'manager',
        lockReason: 'Dikunci: diisi oleh Atasan sesuai target perusahaan.',
      },
      {
        id: 'clm_5',
        no: 5,
        name: 'Koordinasi & negosiasi teknis dengan ceding company, adjuster, dan reinsurer',
        weight: 10,
        targetDescription: 'Feedback positif dari partner & penyelesaian sengketa tepat waktu',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'kriteria',
        ownerRole: 'manager',
        lockReason: 'Dikunci: dinilai oleh Atasan berdasarkan bukti koordinasi partner.',
        checklistCriteria: [
          'Update status klaim berkala dikirim ke ceding minimal setiap 2 minggu',
          'Tidak ada eskalasi keterlambatan konfirmasi ke loss adjuster',
          'Feedback positif dari ceding terkait kejelasan penjelasan teknis klaim',
        ],
      },
      {
        id: 'clm_6',
        no: 6,
        name: 'Pengembangan kompetensi teknis klaim & kontribusi efisiensi alur monitoring klaim',
        weight: 10,
        targetDescription: 'Minimal 1 pelatihan teknis/semester & 1 perbaikan tracking klaim',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'kriteria',
        ownerRole: 'manager',
        lockReason: 'Dikunci: dinilai oleh Atasan berdasarkan pelatihan & efisiensi monitoring.',
        checklistCriteria: [
          'Mengikuti minimal 1 pelatihan/sertifikasi teknis klaim & loss adjusting',
          'Memperbarui daftar bordereaux klaim terbuka secara real-time',
          'Mengajukan minimal 1 perbaikan format checklist verifikasi klaim',
        ],
      },
    ],
  },
  {
    id: 'div_finance',
    name: 'Finance',
    code: 'FIN',
    description:
      'Pengelolaan arus kas, treasury, settlement premi ke reinsurer, settlement klaim ke ceding, serta penagihan aging piutang premi & brokerage.',
    indicators: [
      {
        id: 'fin_1',
        no: 1,
        name: 'Tingkat kehadiran, ketepatan waktu masuk dan pulang kerja, kepatuhan terhadap jam kerja',
        weight: 20,
        targetDescription: '≥ 95% kehadiran per bulan',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 95,
        unit: '%',
        ownerRole: 'hr',
        lockReason: 'Dikunci: diisi oleh HR berdasarkan rekap sistem absensi.',
      },
      {
        id: 'fin_2',
        no: 2,
        name: 'Ketepatan & akurasi settlement premi ke reinsurer, settlement klaim ke ceding, serta penagihan komisi brokerage',
        weight: 35,
        targetDescription: '≥ 98% transaksi settlement akurat & tepat waktu sesuai jatuh tempo PPW',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 98,
        unit: '%',
        ownerRole: 'employee',
        subIndicators: [
          'Settlement Premi ke Reinsurer (Kepatuhan PPW)',
          'Settlement Klaim ke Ceding Company',
          'Monitoring & Penagihan Aging Piutang Premi / Brokerage',
        ],
        objectiveGuidance:
          'Karyawan meng-upload voucher settlement premi/klaim, bukti transfer tepat PPW, dan laporan aging piutang mingguan.',
      },
      {
        id: 'fin_3',
        no: 3,
        name: 'Ketepatan otorisasi pembayaran, proyeksi arus kas mingguan, dan kepatuhan kontrol treasury',
        weight: 20,
        targetDescription: '100% proyeksi arus kas & otorisasi pembayaran sesuai SOP kontrol kas',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 100,
        unit: '%',
        ownerRole: 'manager',
        lockReason: 'Dikunci: dinilai oleh Atasan sesuai ketepatan kontrol kas & likuiditas.',
      },
      {
        id: 'fin_4',
        no: 4,
        name: 'Pencapaian Perusahaan',
        weight: 10,
        targetDescription: '≥ 90% target output perusahaan tercapai',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 90,
        unit: '%',
        ownerRole: 'manager',
        lockReason: 'Dikunci: diisi oleh Atasan sesuai target perusahaan.',
      },
      {
        id: 'fin_5',
        no: 5,
        name: 'Kepatuhan prosedur audit kas/bank dan kontribusi efisiensi proses penagihan & pembayaran',
        weight: 10,
        targetDescription: 'Nol temuan audit mayor & minimal 1 inisiatif efisiensi/semester',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'kriteria',
        ownerRole: 'manager',
        lockReason: 'Dikunci: dinilai oleh Atasan berdasarkan hasil audit & kontrol treasury.',
        checklistCriteria: [
          'Nol temuan audit mayor pada dokumen voucher & otorisasi pembayaran',
          'Monitoring aging piutang premi berjalan mingguan bersama Placement',
          'Mengusulkan minimal 1 perbaikan alur verifikasi pembayaran atau rekonsiliasi bank',
        ],
      },
      {
        id: 'fin_6',
        no: 6,
        name: 'Kemampuan bekerja sama antar divisi dan komunikasi efektif dengan ceding, reinsurer, & perbankan',
        weight: 5,
        targetDescription: 'Feedback positif internal & eksternal',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'kriteria',
        ownerRole: 'manager',
        lockReason: 'Dikunci: dinilai oleh Atasan berdasarkan feedback partner & lintas divisi.',
        checklistCriteria: [
          'Respon konfirmasi bukti transfer/settlement maksimal 1 hari kerja',
          'Koordinasi lancar dengan Accounting & Placement Admin terkait nota debit/kredit',
          'Tidak ada keluhan komunikasi dari pihak partner maupun perbankan',
        ],
      },
    ],
  },
  {
    id: 'div_accounting',
    name: 'Accounting',
    code: 'ACC',
    description:
      'Akurasi rekonsiliasi Statement of Account (SOA), pencatatan jurnal produksi & pajak, closing laporan keuangan, serta pelaporan regulator OJK.',
    indicators: [
      {
        id: 'acc_1',
        no: 1,
        name: 'Tingkat kehadiran, ketepatan waktu masuk dan pulang kerja, kepatuhan terhadap jam kerja',
        weight: 20,
        targetDescription: '≥ 95% kehadiran per bulan',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 95,
        unit: '%',
        ownerRole: 'hr',
        lockReason: 'Dikunci: diisi oleh HR berdasarkan rekap sistem absensi.',
      },
      {
        id: 'acc_2',
        no: 2,
        name: 'Akurasi & ketepatan rekonsiliasi SOA (Statement of Account), pencatatan debit/credit note, dan jurnal produksi',
        weight: 35,
        targetDescription: '≥ 98% rekonsiliasi SOA & jurnal akurat tanpa selisih material',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 98,
        unit: '%',
        ownerRole: 'employee',
        subIndicators: [
          'Rekonsiliasi Statement of Account (SOA) Ceding & Reinsurer',
          'Pencatatan Debit/Credit Note & Jurnal Produksi',
          'Rekonsiliasi Buku Besar & Pajak (PPN / PPh)',
        ],
        objectiveGuidance:
          'Karyawan meng-upload berita acara rekonsiliasi SOA, rekap pencatatan DN/CN, dan kertas kerja rekonsiliasi bulanan.',
      },
      {
        id: 'acc_3',
        no: 3,
        name: 'Ketepatan waktu closing laporan keuangan bulanan/kuartalan, pelaporan pajak, dan laporan OJK',
        weight: 20,
        targetDescription: '100% laporan keuangan & pajak terbit tepat jadwal',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 100,
        unit: '%',
        ownerRole: 'manager',
        lockReason: 'Dikunci: dinilai oleh Atasan sesuai ketepatan jadwal closing & pelaporan.',
      },
      {
        id: 'acc_4',
        no: 4,
        name: 'Pencapaian Perusahaan',
        weight: 10,
        targetDescription: '≥ 90% target output perusahaan tercapai',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 90,
        unit: '%',
        ownerRole: 'manager',
        lockReason: 'Dikunci: diisi oleh Atasan sesuai target perusahaan.',
      },
      {
        id: 'acc_5',
        no: 5,
        name: 'Kepatuhan standar akuntansi (PSAK), kesiapan audit eksternal, dan efisiensi otomasi pembukuan',
        weight: 10,
        targetDescription: 'Nol temuan audit mayor & minimal 1 perbaikan efisiensi/semester',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'kriteria',
        ownerRole: 'manager',
        lockReason: 'Dikunci: dinilai oleh Atasan berdasarkan kesiapan audit & kepatuhan PSAK.',
        checklistCriteria: [
          'Nol temuan audit mayor atas jurnal akuntansi & dokumen pendukung',
          'Seluruh kertas kerja closing bulanan lengkap sebelum tanggal 10',
          'Mengusulkan minimal 1 perbaikan template atau otomasi rekonsiliasi SOA',
        ],
      },
      {
        id: 'acc_6',
        no: 6,
        name: 'Kemampuan bekerja sama antar divisi dan komunikasi efektif dengan auditor, ceding, & reinsurer',
        weight: 5,
        targetDescription: 'Feedback positif internal & auditor eksternal',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'kriteria',
        ownerRole: 'manager',
        lockReason: 'Dikunci: dinilai oleh Atasan berdasarkan feedback partner & auditor.',
        checklistCriteria: [
          'Respon konfirmasi selisih SOA ke partner maksimal 2 hari kerja',
          'Koordinasi lancar dengan Placement Admin & Finance saat pencatatan DN/CN',
          'Tidak ada keluhan komunikasi dari pihak auditor eksternal maupun pajak',
        ],
      },
    ],
  },
  {
    id: 'div_hr_compliance',
    name: 'HR & Compliance',
    code: 'HR-CMP',
    description:
      'Efektivitas administrasi HR, kepatuhan regulasi OJK dan kebijakan internal, akurasi pelaporan, serta pengembangan kompetensi SDM.',
    indicators: [
      {
        id: 'hr_1',
        no: 1,
        name: 'Tingkat kehadiran, ketepatan waktu masuk dan pulang kerja, kepatuhan terhadap jam kerja',
        weight: 20,
        targetDescription: '≥ 95% kehadiran per bulan dan kepatuhan terhadap ketentuan jam kerja perusahaan',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 95,
        unit: '%',
        ownerRole: 'hr',
        lockReason: 'Dikunci: diisi melalui Panel HR berdasarkan rekap absensi resmi.',
      },
      {
        id: 'hr_2',
        no: 2,
        name: 'Menjalankan fungsi HR & Compliance secara tepat waktu, akurat, dan sesuai prosedur serta regulasi yang berlaku (administrasi HR, kepatuhan internal, akurasi data & pelaporan)',
        weight: 45,
        targetDescription: '≥ 95% proses tepat waktu; ≥ 98% akurasi data & dokumentasi; 100% regulatory submission sesuai ketentuan',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 98,
        unit: '%',
        ownerRole: 'employee',
        subIndicators: [
          'Ketepatan Proses Administrasi HR & Onboarding',
          'Akurasi Data Karyawan & Dokumentasi Kepatuhan',
          'Regulatory Submission (OJK / Asosiasi)',
        ],
        objectiveGuidance:
          'Karyawan meng-upload bukti penyelesaian proses HR, akurasi dokumen, serta tanda terima pelaporan regulator.',
      },
      {
        id: 'hr_3',
        no: 3,
        name: 'Pencapaian Perusahaan',
        weight: 10,
        targetDescription: '≥ 90% target output perusahaan tercapai',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 90,
        unit: '%',
        ownerRole: 'manager',
        lockReason: 'Dikunci: diisi oleh Atasan sesuai pencapaian target perusahaan.',
      },
      {
        id: 'hr_4',
        no: 4,
        name: 'Kemampuan bekerja sama antar divisi dan berkomunikasi efektif',
        weight: 5,
        targetDescription: 'Penilaian rekan kerja dan atasan',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'kriteria',
        ownerRole: 'manager',
        lockReason: 'Dikunci: dinilai oleh Atasan berdasarkan checklist kolaborasi lintas divisi.',
        checklistCriteria: [
          'Sosialisasi kebijakan HR & Compliance ke seluruh divisi berjalan efektif',
          'Respon pertanyaan karyawan & kepala divisi ≤ 1 hari kerja',
          'Umpan balik kolaborasi positif dari minimal 3 kepala divisi',
        ],
      },
      {
        id: 'hr_5',
        no: 5,
        name: 'Kemampuan mengembangkan kompetensi dan keahlian secara berkelanjutan sesuai kebutuhan pekerjaan dan ketentuan yang berlaku',
        weight: 5,
        targetDescription: 'Mengikuti ≥ 90% program training wajib; minimal 1 kegiatan pengembangan kompetensi/semester',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'kriteria',
        ownerRole: 'manager',
        lockReason: 'Dikunci: dinilai oleh Atasan berdasarkan partisipasi pelatihan & sertifikasi.',
        checklistCriteria: [
          'Mengikuti ≥ 90% program training & sertifikasi kepatuhan wajib',
          'Menyelesaikan minimal 1 workshop HR/regulasi per semester',
          'Mengimplementasikan modul evaluasi atau SOP baru dari hasil pelatihan',
        ],
      },
      {
        id: 'hr_6',
        no: 6,
        name: 'Kemampuan untuk mengambil peran aktif dan berkontribusi terhadap efisiensi proses kerja',
        weight: 10,
        targetDescription: 'Minimal 1 usulan perbaikan proses kerja/semester dan ≥ 90% tugas diselesaikan sesuai target waktu',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'kriteria',
        ownerRole: 'manager',
        lockReason: 'Dikunci: dinilai oleh Atasan berdasarkan usulan perbaikan & ketepatan tugas.',
        checklistCriteria: [
          'Menyelesaikan ≥ 90% tugas administrasi & audit kepatuhan tepat waktu',
          'Mengajukan minimal 1 perbaikan sistem absensi, onboarding, atau arsip',
          'Melakukan evaluasi berkala kepatuhan SOP lintas unit',
        ],
      },
      {
        id: 'hr_7',
        no: 7,
        name: 'Komunikasi dan koordinasi antar pihak',
        weight: 5,
        targetDescription: 'Feedback dari pihak internal dan external; komunikasi dan koordinasi dilakukan secara tepat waktu dan efektif',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'kriteria',
        ownerRole: 'manager',
        lockReason: 'Dikunci: dinilai oleh Atasan berdasarkan bukti koordinasi internal/eksternal.',
        checklistCriteria: [
          'Koordinasi pelaporan regulator/asosiasi terlaksana sebelum tenggat',
          'Notulensi & tindak lanjut rapat internal terdokumentasi rapi',
          'Tidak ada temuan keterlambatan korespondensi eksternal',
        ],
      },
    ],
  },
  {
    id: 'div_general_affairs',
    name: 'General Affairs',
    code: 'GA',
    description:
      'Pengelolaan operasional kantor, pengadaan & pemeliharaan aset/fasilitas, koordinasi vendor & perangkat kerja, serta dukungan K3 dan kearsipan.',
    indicators: [
      {
        id: 'ga_1',
        no: 1,
        name: 'Tingkat kehadiran, ketepatan waktu masuk dan pulang kerja, kepatuhan terhadap jam kerja',
        weight: 20,
        targetDescription: '≥ 95% kehadiran per bulan',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 95,
        unit: '%',
        ownerRole: 'hr',
        lockReason: 'Dikunci: diisi oleh HR berdasarkan rekap absensi resmi.',
      },
      {
        id: 'ga_2',
        no: 2,
        name: 'Penyelesaian layanan operasional kantor, pengadaan kebutuhan kerja, serta pemeliharaan fasilitas & aset perusahaan',
        weight: 35,
        targetDescription: '≥ 95% permintaan layanan & pengadaan selesai sesuai SLA',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 95,
        unit: '%',
        ownerRole: 'employee',
        subIndicators: [
          'Pengelolaan Aset & Pemeliharaan Fasilitas Kantor',
          'Pengadaan Perlengkapan & Evaluasi Vendor (SLA)',
          'Dukungan Operasional, Perjalanan Dinas & Kearsipan',
        ],
        objectiveGuidance:
          'Karyawan meng-upload log pemeliharaan aset/fasilitas, berita acara pengadaan vendor, dan rekap tiket layanan operasional.',
      },
      {
        id: 'ga_3',
        no: 3,
        name: 'Kepatuhan administrasi aset, kelengkapan dokumen kontrak vendor/sewa, dan efisiensi anggaran operasional',
        weight: 15,
        targetDescription: '100% aset tercatat & kontrak vendor terdokumentasi rapi',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 100,
        unit: '%',
        ownerRole: 'manager',
        lockReason: 'Dikunci: dievaluasi Atasan berdasarkan audit inventaris & anggaran GA.',
      },
      {
        id: 'ga_4',
        no: 4,
        name: 'Pencapaian Perusahaan',
        weight: 10,
        targetDescription: '≥ 90% target output perusahaan tercapai',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 90,
        unit: '%',
        ownerRole: 'manager',
        lockReason: 'Dikunci: diisi oleh Atasan sesuai target perusahaan.',
      },
      {
        id: 'ga_5',
        no: 5,
        name: 'Inisiatif perbaikan tata kelola kantor, K3 (keselamatan kerja), dan efisiensi biaya operasional',
        weight: 10,
        targetDescription: 'Minimal 1 inisiatif efisiensi / K3 per kuartal',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'kriteria',
        ownerRole: 'manager',
        lockReason: 'Dikunci: dinilai oleh Atasan berdasarkan implementasi efisiensi & K3.',
        checklistCriteria: [
          'Melaksanakan minimal 1 inisiatif penghematan biaya operasional/utilitas',
          'Melakukan pemeriksaan rutin keamanan gedung & perlengkapan K3',
          'Menjaga dokumentasi aset perangkat & jadwal perawatan 100% mutakhir',
        ],
      },
      {
        id: 'ga_6',
        no: 6,
        name: 'Kemampuan bekerja sama antar divisi dan ketanggapan layanan dukungan internal',
        weight: 10,
        targetDescription: 'Kepuasan layanan internal lintas divisi ≥ 90%',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'kriteria',
        ownerRole: 'manager',
        lockReason: 'Dikunci: dinilai oleh Atasan berdasarkan feedback karyawan & divisi.',
        checklistCriteria: [
          'Respon awal permintaan fasilitas/logistik mendesak ≤ 2 jam kerja',
          'Koordinasi penyediaan ruang rapat & perjalanan dinas berjalan lancar',
          'Feedback positif dari seluruh divisi atas dukungan operasional kantor',
        ],
      },
    ],
  },
];

export const SEED_EMPLOYEES: EmployeeRecord[] = [
  // Placement (4 staff)
  {
    id: 'emp_relic',
    name: 'Relic Hadiyan',
    roleTitle: 'Placement Staff',
    divisionId: 'div_placement',
    divisionName: 'Placement',
    status: 'active',
  },
  {
    id: 'emp_hanzholah',
    name: 'Muhammad Hanzholah Ar Ramadhani',
    roleTitle: 'Placement Staff',
    divisionId: 'div_placement',
    divisionName: 'Placement',
    status: 'active',
  },
  {
    id: 'emp_azmi_rizky',
    name: 'Azmi Rizky Rahman Putra',
    roleTitle: 'Placement Staff',
    divisionId: 'div_placement',
    divisionName: 'Placement',
    status: 'active',
  },
  {
    id: 'emp_audrey',
    name: 'Audrey Tabitha Ariani Pasaribu',
    roleTitle: 'Placement Staff',
    divisionId: 'div_placement',
    divisionName: 'Placement',
    status: 'active',
  },
  // Placement Admin (2)
  {
    id: 'emp_theresia',
    name: 'Theresia Anggita Dian Sekarani',
    roleTitle: 'Admin Placement Staff',
    divisionId: 'div_placement_admin',
    divisionName: 'Placement Admin',
    status: 'active',
  },
  {
    id: 'emp_meisya',
    name: 'Meisya Wulandari',
    roleTitle: 'Admin Placement Staff',
    divisionId: 'div_placement_admin',
    divisionName: 'Placement Admin',
    status: 'active',
  },
  // Claim (2 staff)
  {
    id: 'emp_robby',
    name: 'Robby Farizky',
    roleTitle: 'Claim Staff',
    divisionId: 'div_claim',
    divisionName: 'Claim',
    status: 'active',
  },
  {
    id: 'emp_felicia',
    name: 'Felicia Catherine Genesia M',
    roleTitle: 'Claim Staff',
    divisionId: 'div_claim',
    divisionName: 'Claim',
    status: 'active',
  },
  // Finance (2 staff)
  {
    id: 'emp_lidya',
    name: 'Lidya Aprilia Litamahuputty',
    roleTitle: 'Finance & Credit Control Staff',
    divisionId: 'div_finance',
    divisionName: 'Finance',
    status: 'active',
  },
  {
    id: 'emp_andi',
    name: 'Andi Yusuf Indra Dewa',
    roleTitle: 'Credit Control Staff',
    divisionId: 'div_finance',
    divisionName: 'Finance',
    status: 'active',
  },
  // Accounting (1 staff)
  {
    id: 'emp_intan',
    name: 'Intan Nurlela',
    roleTitle: 'Accounting Staff',
    divisionId: 'div_accounting',
    divisionName: 'Accounting',
    status: 'active',
  },
  // HR & Compliance (1)
  {
    id: 'emp_muhammad_azmi',
    name: 'Muhammad Azmi',
    roleTitle: 'Human Resources Staff',
    divisionId: 'div_hr_compliance',
    divisionName: 'HR & Compliance',
    status: 'active',
  },
  // General Affairs (2)
  {
    id: 'emp_aan',
    name: 'Aan Anwar',
    roleTitle: 'General Affairs Staff',
    divisionId: 'div_general_affairs',
    divisionName: 'General Affairs',
    status: 'active',
  },
  {
    id: 'emp_widhia',
    name: 'Widhia Listyowati',
    roleTitle: 'General Affairs Staff',
    divisionId: 'div_general_affairs',
    divisionName: 'General Affairs',
    status: 'active',
  },
];

// Deterministic performance multiplier per employee & quarter so trends look realistic
const EMPLOYEE_PROFILES: Record<string, { baseRatio: number; trendStep: number; note: string }> = {
  emp_relic: {
    baseRatio: 1.02,
    trendStep: 0.014,
    note: 'Konsisten memenuhi target placement hit ratio dan menjaga kelengkapan dokumen ceding company.',
  },
  emp_hanzholah: {
    baseRatio: 0.98,
    trendStep: 0.018,
    note: 'Progres prospek baru meningkat tiap kuartal; kelengkapan dokumen placement terjaga baik.',
  },
  emp_azmi_rizky: {
    baseRatio: 0.96,
    trendStep: 0.02,
    note: 'Koordinasi renewal dan tindak lanjut kapasitas placement berjalan semakin solid.',
  },
  emp_audrey: {
    baseRatio: 0.95,
    trendStep: 0.022,
    note: 'Aktif mendukung pipeline placement fakultatif dan komunikasi responsif dengan partner.',
  },
  emp_theresia: {
    baseRatio: 1.03,
    trendStep: 0.01,
    note: 'Penyusunan Offering Slip & Closing Slip rata-rata <= 2 hari kerja dengan tingkat akurasi input produksi tinggi.',
  },
  emp_meisya: {
    baseRatio: 0.96,
    trendStep: 0.02,
    note: 'Ketepatan input data produksi & borderaux meningkat stabil di Q2-Q4.',
  },
  emp_robby: {
    baseRatio: 0.97,
    trendStep: 0.016,
    note: 'Verifikasi dokumen klaim sesuai SLA dengan eskalasi kasus yang terstruktur.',
  },
  emp_felicia: {
    baseRatio: 0.94,
    trendStep: 0.022,
    note: 'Kecepatan verifikasi berkas klaim awal dan komunikasi dengan ceding membaik setiap kuartal.',
  },
  emp_lidya: {
    baseRatio: 0.97,
    trendStep: 0.018,
    note: 'Monitoring penagihan premi dan pencocokan voucher settlement berjalan tepat waktu.',
  },
  emp_andi: {
    baseRatio: 0.95,
    trendStep: 0.02,
    note: 'Tindak lanjut aging piutang premi & koordinasi credit control dengan tim Placement efektif.',
  },
  emp_intan: {
    baseRatio: 0.96,
    trendStep: 0.018,
    note: 'Rekonsiliasi SOA ceding/reinsurer dan pencatatan debit/credit note akurat tanpa selisih material.',
  },
  emp_muhammad_azmi: {
    baseRatio: 1.01,
    trendStep: 0.014,
    note: 'Administrasi HR, rekap absensi, dokumentasi kepatuhan, dan pelaporan internal terselesaikan tepat waktu.',
  },
  emp_aan: {
    baseRatio: 1.0,
    trendStep: 0.015,
    note: 'Pemeliharaan fasilitas kantor, inventaris aset, dan dukungan operasional berjalan responsif.',
  },
  emp_widhia: {
    baseRatio: 0.97,
    trendStep: 0.018,
    note: 'Pengadaan kebutuhan operasional, koordinasi vendor, dan layanan GA lintas divisi terlaksana baik.',
  },
};

export interface SeedPlacementTemplate {
  accountInsured: string;
  cedant: string;
  lineOfBusiness: PlacementLineOfBusiness;
  dealType: 'New' | 'Renewal';
  currency: PlacementCurrency;
  targetBrokerage: number;
  requestedCap: number;
  reinsurancePanel: string;
  brokerReinsurance: string;
}

export const SEED_PLACEMENT_TEMPLATES: SeedPlacementTemplate[] = [
  {
    accountInsured: 'PT Pertamina Hulu Energi - Offshore Package',
    cedant: 'PT Asuransi Tugu Pratama Indonesia Tbk',
    lineOfBusiness: 'PAR',
    dealType: 'Renewal',
    currency: 'IDR',
    targetBrokerage: 280000000,
    requestedCap: 100,
    reinsurancePanel: 'Tugu Re (40%), Marein (35%), IndoRe (25%)',
    brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
  },
  {
    accountInsured: 'PT PLN Nusantara Power - Property & Turbine',
    cedant: 'PT Asuransi Jasa Indonesia (Jasindo)',
    lineOfBusiness: 'CAR',
    dealType: 'Renewal',
    currency: 'IDR',
    targetBrokerage: 240000000,
    requestedCap: 100,
    reinsurancePanel: 'IndoRe (45%), NasRe (35%), Reindo (20%)',
    brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
  },
  {
    accountInsured: 'PT Krakatau Posco - Steel Mill Breakdown',
    cedant: 'PT Asuransi Astra Buana',
    lineOfBusiness: 'MB',
    dealType: 'New',
    currency: 'IDR',
    targetBrokerage: 185000000,
    requestedCap: 85,
    reinsurancePanel: 'Marein (50%), NasRe (35%)',
    brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
  },
  {
    accountInsured: 'PT Pelabuhan Indonesia - Marine Hull Fleet',
    cedant: 'PT Asuransi Sinar Mas',
    lineOfBusiness: 'MHL',
    dealType: 'Renewal',
    currency: 'USD',
    targetBrokerage: 15000,
    requestedCap: 100,
    reinsurancePanel: 'Swiss Re (50%), Hannover Re (30%), IndoRe (20%)',
    brokerReinsurance: 'Adhilintas Re / Co-Broker Singapore',
  },
  {
    accountInsured: 'PT Adaro Energy Indonesia - Heavy Equipment Fleet',
    cedant: 'PT BRI Asuransi Indonesia (BRINS)',
    lineOfBusiness: 'CPM',
    dealType: 'New',
    currency: 'IDR',
    targetBrokerage: 165000000,
    requestedCap: 75,
    reinsurancePanel: 'Tugu Re (40%), Reindo (35%)',
    brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
  },
];

export const SHARED_PRIOR_YEAR_RENEWAL_POOL: Array<{
  accountInsured: string;
  cedant: string;
  lineOfBusiness: PlacementLineOfBusiness;
  currency: PlacementCurrency;
  priorYearBrokerageIncome: number;
  requestedCap: number;
  reinsurancePanel: string;
  brokerReinsurance: string;
}> = [
  {
    accountInsured: 'PT Pertamina Hulu Energi - Offshore Package',
    cedant: 'PT Asuransi Tugu Pratama Indonesia Tbk',
    lineOfBusiness: 'PAR',
    currency: 'IDR',
    priorYearBrokerageIncome: 280000000,
    requestedCap: 100,
    reinsurancePanel: 'Tugu Re (40%), Marein (35%), IndoRe (25%)',
    brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
  },
  {
    accountInsured: 'PT PLN Nusantara Power - Property & Turbine',
    cedant: 'PT Asuransi Jasa Indonesia (Jasindo)',
    lineOfBusiness: 'CAR',
    currency: 'IDR',
    priorYearBrokerageIncome: 240000000,
    requestedCap: 100,
    reinsurancePanel: 'IndoRe (45%), NasRe (35%), Reindo (20%)',
    brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
  },
  {
    accountInsured: 'PT Pelabuhan Indonesia - Marine Hull Fleet',
    cedant: 'PT Asuransi Sinar Mas',
    lineOfBusiness: 'MHL',
    currency: 'USD',
    priorYearBrokerageIncome: 15000,
    requestedCap: 100,
    reinsurancePanel: 'Swiss Re (50%), Hannover Re (30%), IndoRe (20%)',
    brokerReinsurance: 'Adhilintas Re / Co-Broker Singapore',
  },
  {
    accountInsured: 'PT Indocement Tunggal Prakarsa - Plant & Cargo',
    cedant: 'PT Asuransi Central Asia (ACA)',
    lineOfBusiness: 'MOP',
    currency: 'IDR',
    priorYearBrokerageIncome: 195000000,
    requestedCap: 100,
    reinsurancePanel: 'Marein (45%), IndoRe (35%), NasRe (20%)',
    brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
  },
  {
    accountInsured: 'PT Pupuk Kalimantan Timur - Industrial Special Risk',
    cedant: 'PT Asuransi Jasa Tania Tbk',
    lineOfBusiness: 'TS',
    currency: 'IDR',
    priorYearBrokerageIncome: 215000000,
    requestedCap: 100,
    reinsurancePanel: 'IndoRe (40%), Reindo (40%), NasRe (20%)',
    brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
  },
  {
    accountInsured: 'PT Vale Indonesia Tbk - Mining & Processing Plant',
    cedant: 'PT Asuransi MSIG Indonesia',
    lineOfBusiness: 'PAR',
    currency: 'USD',
    priorYearBrokerageIncome: 14500,
    requestedCap: 100,
    reinsurancePanel: 'SCOR (45%), Swiss Re (35%), IndoRe (20%)',
    brokerReinsurance: 'Adhilintas Re / Co-Broker',
  },
];

const SEED_NEW_BUSINESS_TEMPLATES: SeedPlacementTemplate[] = [
  {
    accountInsured: 'PT Krakatau Posco - Steel Mill Breakdown',
    cedant: 'PT Asuransi Astra Buana',
    lineOfBusiness: 'MB',
    dealType: 'New',
    currency: 'IDR',
    targetBrokerage: 185000000,
    requestedCap: 85,
    reinsurancePanel: 'Marein (50%), NasRe (35%)',
    brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
  },
  {
    accountInsured: 'PT Adaro Energy Indonesia - Heavy Equipment Fleet',
    cedant: 'PT BRI Asuransi Indonesia (BRINS)',
    lineOfBusiness: 'CPM',
    dealType: 'New',
    currency: 'IDR',
    targetBrokerage: 165000000,
    requestedCap: 75,
    reinsurancePanel: 'Tugu Re (40%), Reindo (35%)',
    brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
  },
  {
    accountInsured: 'PT Jasa Marga (Persero) - Toll Liability Package',
    cedant: 'PT Asuransi Kredit Indonesia (Askrindo)',
    lineOfBusiness: 'CGL',
    dealType: 'New',
    currency: 'IDR',
    targetBrokerage: 175000000,
    requestedCap: 90,
    reinsurancePanel: 'Reindo (50%), Tugu Re (40%)',
    brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
  },
];

export function buildSeedPriorYearRenewals(): PriorYearRenewalItem[] {
  const priorYear = DEFAULT_YEAR - 1;
  const items: PriorYearRenewalItem[] = [];

  // Pool Renewal dibuat PER-TAHUN: satu baris per akun (bukan diduplikasi per kuartal).
  // Sekali diambil (di kuartal mana pun), akun terkunci untuk setahun penuh.
  const ts = `${priorYear}-02-15T09:00:00.000Z`;
  SHARED_PRIOR_YEAR_RENEWAL_POOL.forEach((poolItem, idx) => {
    const monthNum = String((idx % 12) + 1).padStart(2, '0');
    items.push({
      id: `pyren_pool_${idx + 1}`,
      divisionId: 'div_placement',
      year: priorYear,
      accountInsured: poolItem.accountInsured,
      cedant: poolItem.cedant,
      lineOfBusiness: poolItem.lineOfBusiness,
      currency: poolItem.currency,
      priorYearBrokerageIncome: poolItem.priorYearBrokerageIncome,
      placementOwner: 'Pool Tim Placement',
      reinsurancePanel: poolItem.reinsurancePanel,
      brokerReinsurance: poolItem.brokerReinsurance,
      // Period of Insurance polis yang sedang berjalan (akan jatuh tempo & jadi renewal)
      poiStart: `${priorYear}-${monthNum}-01`,
      poiEnd: `${DEFAULT_YEAR}-${monthNum}-01`,
      isTbaPlaceholder: true,
      remarks:
        idx >= 4
          ? `Belum diambil tim pada ${DEFAULT_YEAR} (Tersedia untuk direbut · TBA).`
          : `Buku Renewal ${priorYear} keseluruhan tim (TBA).`,
      createdAtIso: ts,
      updatedAtIso: ts,
    });
  });

  return items;
}

function buildPlacementDealsForEmployee(
  emp: EmployeeRecord,
  empIndex: number,
  quarter: Quarter,
  qIdx: number,
  assessmentId: string
): PlacementDealItem[] {
  const deals: PlacementDealItem[] = [];
  const monthNum = String(Math.min(12, qIdx * 3 + 2)).padStart(2, '0');
  const isQ4 = quarter === 'Q4';

  // 1) Each Placement employee claims ONE distinct prior-year shared pool renewal account.
  //    Pool Renewal bersifat TAHUNAN: klaim dilakukan sekali (di Q1) dan terkunci untuk
  //    setahun penuh — tidak diduplikasi tiap kuartal.
  if (qIdx === 0) {
    const claimedPool =
      SHARED_PRIOR_YEAR_RENEWAL_POOL[empIndex % SHARED_PRIOR_YEAR_RENEWAL_POOL.length];
    const claimedPoolId = `pyren_pool_${(empIndex % SHARED_PRIOR_YEAR_RENEWAL_POOL.length) + 1}`;
    const renStatus: PlacementDealItem['status'] = empIndex === 3 ? 'In Progress' : 'Bound';
    const renActual =
      renStatus === 'Bound'
        ? claimedPool.currency === 'IDR'
          ? Math.round((claimedPool.priorYearBrokerageIncome * 1.03) / 1_000_000) * 1_000_000
          : Math.round((claimedPool.priorYearBrokerageIncome * 1.03) / 100) * 100
        : 0;
    const renPlacedCap =
      renStatus === 'Bound'
        ? claimedPool.requestedCap
        : Math.round(claimedPool.requestedCap * 0.65);

    deals.push({
      id: `pdeal_${emp.id}_${quarter}_ren_1`,
      assessmentId,
      employeeId: emp.id,
      divisionId: emp.divisionId,
      indicatorId: 'plc_2',
      quarter,
      year: DEFAULT_YEAR,
      accountInsured: claimedPool.accountInsured,
      cedant: claimedPool.cedant,
      lineOfBusiness: claimedPool.lineOfBusiness,
      placementOwner: emp.name,
      dealType: 'Renewal',
      currency: claimedPool.currency,
      targetBrokerageIncome: claimedPool.priorYearBrokerageIncome,
      actualBrokerageIncome: renActual,
      requestedCapacityPct: claimedPool.requestedCap,
      placedCapacityPct: renPlacedCap,
      reinsurancePanel: claimedPool.reinsurancePanel,
      brokerReinsurance: claimedPool.brokerReinsurance,
      status: renStatus,
      remarks:
        renStatus === 'Bound'
          ? `Renewal diambil & closing dikonfirmasi oleh ${emp.name} (${DEFAULT_YEAR}).`
          : `Sedang diproses ${emp.name}; menunggu konfirmasi kapasitas panel.`,
      priorYearRefId: claimedPoolId,
      poiStart: `${DEFAULT_YEAR}-01-01`,
      poiEnd: `${DEFAULT_YEAR}-12-31`,
      verificationStatus: renStatus === 'Bound' ? 'verified' : 'pending',
      createdAtIso: `${DEFAULT_YEAR}-${monthNum}-10T09:00:00.000Z`,
      updatedAtIso: `${DEFAULT_YEAR}-${monthNum}-10T09:00:00.000Z`,
    });
  }

  // 2) Add New Business accounts for each Placement employee
  SEED_NEW_BUSINESS_TEMPLATES.forEach((tpl, nIdx) => {
    let status: PlacementDealItem['status'] = 'Bound';
    if (nIdx === 2) {
      status = isQ4 ? 'In Progress' : empIndex % 2 === 1 ? 'Lost' : 'Bound';
    }

    const scaleTarget =
      Math.round((tpl.targetBrokerage * (0.92 + empIndex * 0.04)) / 1_000_000) * 1_000_000;
    const actualBrokerage =
      status === 'Bound'
        ? Math.round((scaleTarget * (nIdx === 0 ? 1.02 : 0.98)) / 1_000_000) * 1_000_000
        : 0;
    const placedCapacity =
      status === 'Bound'
        ? tpl.requestedCap
        : status === 'In Progress'
          ? Math.round(tpl.requestedCap * 0.65)
          : 0;

    const ts = `${DEFAULT_YEAR}-${monthNum}-${String(14 + nIdx * 3).padStart(2, '0')}T09:00:00.000Z`;
    deals.push({
      id: `pdeal_${emp.id}_${quarter}_new_${nIdx + 1}`,
      assessmentId,
      employeeId: emp.id,
      divisionId: emp.divisionId,
      indicatorId: 'plc_2',
      quarter,
      year: DEFAULT_YEAR,
      accountInsured: tpl.accountInsured,
      cedant: tpl.cedant,
      lineOfBusiness: tpl.lineOfBusiness,
      placementOwner: emp.name,
      dealType: 'New',
      currency: tpl.currency,
      targetBrokerageIncome: scaleTarget,
      actualBrokerageIncome: actualBrokerage,
      requestedCapacityPct: tpl.requestedCap,
      placedCapacityPct: placedCapacity,
      reinsurancePanel: tpl.reinsurancePanel,
      brokerReinsurance: tpl.brokerReinsurance,
      status,
      remarks:
        status === 'Bound'
          ? `Closing slip dikonfirmasi reinsurer panel (${quarter} ${DEFAULT_YEAR}).`
          : status === 'In Progress'
            ? 'Follow-up firm order & kapasitas panel luar negeri.'
            : 'Rate pasar kompetitor lebih rendah; evaluasi struktur ulang.',
      poiStart: `${DEFAULT_YEAR}-${monthNum}-01`,
      poiEnd: `${DEFAULT_YEAR + 1}-${monthNum}-01`,
      verificationStatus: qIdx < 3 ? 'verified' : status === 'Bound' ? 'verified' : 'pending',
      createdAtIso: ts,
      updatedAtIso: ts,
    });
  });

  return deals;
}

export function buildSeedAssessmentsAndLogs(): {
  assessments: QuarterlyAssessment[];
  workLogs: WorkLogItem[];
  placementDeals: PlacementDealItem[];
  priorYearRenewals: PriorYearRenewalItem[];
} {
  const assessments: QuarterlyAssessment[] = [];
  const workLogs: WorkLogItem[] = [];
  const placementDeals: PlacementDealItem[] = [];
  const priorYearRenewals = buildSeedPriorYearRenewals();
  const divisionMap = new Map(SEED_DIVISIONS.map((d) => [d.id, d]));

  let placementEmpCounter = 0;

  for (const emp of SEED_EMPLOYEES) {
    const division = divisionMap.get(emp.divisionId);
    if (!division) continue;
    const profile = EMPLOYEE_PROFILES[emp.id] ?? {
      baseRatio: 0.96,
      trendStep: 0.01,
      note: 'Performa stabil sesuai target kuartalan.',
    };
    const currentPlacementEmpIndex =
      emp.divisionId === 'div_placement' ? placementEmpCounter++ : 0;

    QUARTERS.forEach((quarter: Quarter, qIdx: number) => {
      const ratioFactor = Math.min(1.08, profile.baseRatio + qIdx * profile.trendStep);
      const assessmentId = `asmt_${emp.id}_${DEFAULT_YEAR}_${quarter}`;

      if (emp.divisionId === 'div_placement') {
        const empDeals = buildPlacementDealsForEmployee(
          emp,
          currentPlacementEmpIndex,
          quarter,
          qIdx,
          assessmentId
        );
        placementDeals.push(...empDeals);
      }

      const entries: IndicatorEntry[] = division.indicators.map((ind, idx) => {
        if (ind.inputMode === 'checklist' && ind.checklistCriteria) {
          const total = ind.checklistCriteria.length;
          const count =
            ratioFactor >= 1.02
              ? total
              : ratioFactor >= 0.94
                ? Math.max(1, total - 1)
                : Math.max(1, total - 2);
          return {
            indicatorId: ind.id,
            actualValue: count,
            targetValue: total,
            checkedCriteriaIndices: Array.from({ length: count }, (_, i) => i),
            objectiveScore: 0,
            weightedScore: 0,
            feedbackAtasan:
              count === total
                ? 'Memenuhi seluruh kriteria objektif dengan konsisten.'
                : 'Sebagian kriteria terpenuhi; lengkapi bukti di kuartal berikutnya.',
          };
        }

        // Metric mode
        const jitter = ((idx % 3) - 1) * 0.015;
        const effectiveRatio = Math.max(0.7, ratioFactor + jitter);
        let actualValue: number;

        if (ind.direction === 'lower_is_better') {
          actualValue = Number((ind.defaultTargetValue / effectiveRatio).toFixed(1));
        } else {
          const rawActual = ind.defaultTargetValue * effectiveRatio;
          actualValue =
            ind.unit === '%'
              ? Number(Math.min(100, rawActual).toFixed(1))
              : Number(rawActual.toFixed(1));
        }

        // Skip generic WorkLogItem for plc_2 because Placement #2 is tracked via PlacementDealItem rows
        if (ind.id !== 'plc_2') {
          if (idx === 1 && ind.subIndicatorSpecs && ind.subIndicatorSpecs.length > 0) {
            ind.subIndicatorSpecs.forEach((spec, sIdx) => {
              const specActual =
                spec.direction === 'lower_is_better'
                  ? Number(Math.max(0.5, spec.defaultTargetValue / effectiveRatio).toFixed(1))
                  : spec.unit === '%'
                    ? Number(Math.min(100, spec.defaultTargetValue * effectiveRatio).toFixed(1))
                    : Number((spec.defaultTargetValue * effectiveRatio).toFixed(1));
              workLogs.push({
                id: `log_${emp.id}_${quarter}_${ind.id}_sub${sIdx + 1}`,
                assessmentId,
                employeeId: emp.id,
                divisionId: division.id,
                indicatorId: ind.id,
                subIndicatorName: spec.name,
                quarter,
                year: DEFAULT_YEAR,
                title: `${spec.name.split('(')[0].trim()} (${quarter} ${DEFAULT_YEAR})`,
                metricActual: specActual,
                metricTarget: spec.defaultTargetValue,
                unit: spec.unit,
                evidenceNote: `Realisasi ${specActual} ${spec.unit} (target ${spec.defaultTargetValue} ${spec.unit}, bobot ${spec.weight}%).`,
                attachmentName: '',
                attachmentType: '',
                attachmentSize: 0,
                attachmentUrl: '',
                verificationStatus: qIdx < 3 ? 'verified' : 'pending',
                createdAtIso: `${DEFAULT_YEAR}-0${Math.min(9, (qIdx + 1) * 3)}-25T09:0${sIdx}:00.000Z`,
              });
            });
          } else if (idx < 2) {
            const logId = `log_${emp.id}_${quarter}_${ind.id}`;
            workLogs.push({
              id: logId,
              assessmentId,
              employeeId: emp.id,
              divisionId: division.id,
              indicatorId: ind.id,
              subIndicatorName:
                idx === 0
                  ? 'Rekap Sistem Absensi HR'
                  : ind.subIndicators?.[0] ?? `Deliverable Utama ${division.code}`,
              quarter,
              year: DEFAULT_YEAR,
              title:
                idx === 0
                  ? `Rekap Presensi & Kepatuhan Jam Kerja ${quarter} ${DEFAULT_YEAR}`
                  : `Realisasi Utama ${division.code} ${quarter} ${DEFAULT_YEAR}`,
              metricActual: actualValue,
              metricTarget: ind.defaultTargetValue,
              unit: ind.unit,
              evidenceNote:
                idx === 0
                  ? `Terverifikasi dari sistem absensi HR (${actualValue}${ind.unit} vs target ${ind.defaultTargetValue}${ind.unit}).`
                  : `Rekap capaian terukur kuartal ${quarter} (${actualValue} ${ind.unit}).`,
              attachmentName: '',
              attachmentType: '',
              attachmentSize: 0,
              attachmentUrl: '',
              verificationStatus: qIdx < 3 ? 'verified' : 'pending',
              createdAtIso: `${DEFAULT_YEAR}-0${Math.min(9, (qIdx + 1) * 3)}-25T09:00:00.000Z`,
            });
          }
        }

        return {
          indicatorId: ind.id,
          actualValue,
          targetValue: ind.defaultTargetValue,
          checkedCriteriaIndices: [],
          objectiveScore: 0,
          weightedScore: 0,
          feedbackAtasan:
            effectiveRatio >= 1
              ? 'Target tercapai secara objektif.'
              : 'Perlu peningkatan pencapaian pada indikator ini.',
        };
      });

      const baseAssessment: QuarterlyAssessment = {
        id: assessmentId,
        employeeId: emp.id,
        divisionId: division.id,
        quarter,
        year: DEFAULT_YEAR,
        indicatorEntries: entries,
        totalScore: 0,
        ratingCategory: 'Cukup (Fair)',
        managerNote: profile.note,
        status: qIdx < 3 ? 'approved' : 'submitted',
        updatedAtIso: `${DEFAULT_YEAR}-0${Math.min(9, (qIdx + 1) * 3)}-28T10:30:00.000Z`,
      };

      const assessmentLogs = workLogs.filter((l) => l.assessmentId === assessmentId);
      const assessmentDeals = placementDeals.filter((d) => d.assessmentId === assessmentId);
      assessments.push(
        recalculateAssessment(
          division,
          baseAssessment,
          assessmentLogs,
          assessmentDeals,
          priorYearRenewals
        )
      );
    });
  }

  // Second pass: recalculate Placement assessments with complete division-wide deals so teamRenewalBoundCount is exact across all 4 staff
  const plcDivision = divisionMap.get('div_placement');
  const finalAssessments = plcDivision
    ? assessments.map((asmt) =>
        asmt.divisionId === 'div_placement'
          ? recalculateAssessment(
              plcDivision,
              asmt,
              workLogs,
              placementDeals,
              priorYearRenewals
            )
          : asmt
      )
    : assessments;

  // Populate initial claim metadata on shared prior-year pool items
  const claimByPoolId = new Map<string, PlacementDealItem>();
  for (const d of placementDeals) {
    if (d.priorYearRefId && !claimByPoolId.has(d.priorYearRefId)) {
      claimByPoolId.set(d.priorYearRefId, d);
    }
  }
  const enrichedPriorRenewals: PriorYearRenewalItem[] = priorYearRenewals.map((item) => {
    const claim = claimByPoolId.get(item.id);
    if (!claim) return item;
    return {
      ...item,
      claimedByEmployeeId: claim.employeeId,
      claimedByName: claim.placementOwner,
      claimedDealId: claim.id,
      claimedDealStatus: claim.status,
      claimedAtIso: claim.createdAtIso,
    };
  });

  return {
    assessments: finalAssessments,
    workLogs,
    placementDeals,
    priorYearRenewals: enrichedPriorRenewals,
  };
}

/**
 * Membangun kerangka penilaian KOSONG: satu QuarterlyAssessment berstatus 'draft'
 * untuk setiap karyawan di tiap kuartal, dengan indicatorEntries ter-reset (skor 0),
 * tanpa data demo (tanpa worklog/placement/renewal). Dipakai saat seed bersih agar
 * panel atasan & karyawan menampilkan baris penilaian yang siap diisi, bukan kosong.
 */
export function buildBlankAssessments(
  employees: EmployeeRecord[] = SEED_EMPLOYEES,
  divisions: DivisionTemplate[] = SEED_DIVISIONS,
  year: number = DEFAULT_YEAR
): QuarterlyAssessment[] {
  const assessments: QuarterlyAssessment[] = [];
  const divisionMap = new Map(divisions.map((d) => [d.id, d]));

  for (const emp of employees) {
    const division = divisionMap.get(emp.divisionId);
    if (!division) continue;

    QUARTERS.forEach((quarter: Quarter) => {
      // Satu entri per indikator, semua ter-reset ke 0 (belum dinilai). Sengaja TIDAK
      // memakai recalculateAssessment agar skor tetap 0 (default metrik = target bisa
      // menghasilkan skor penuh, itu bukan yang kita mau untuk kerangka kosong).
      const entries: IndicatorEntry[] = division.indicators.map((ind) => ({
        indicatorId: ind.id,
        actualValue: 0,
        targetValue:
          ind.inputMode === 'checklist'
            ? ind.checklistCriteria?.length || 1
            : ind.defaultTargetValue,
        checkedCriteriaIndices: [],
        objectiveScore: 0,
        weightedScore: 0,
        feedbackAtasan: '',
      }));

      assessments.push({
        id: `asmt_${emp.id}_${year}_${quarter}`,
        employeeId: emp.id,
        divisionId: division.id,
        quarter,
        year,
        indicatorEntries: entries,
        totalScore: 0,
        ratingCategory: 'Cukup (Fair)',
        managerNote: '',
        status: 'draft',
        updatedAtIso: `${year}-01-01T00:00:00.000Z`,
      });
    });
  }

  return assessments;
}
