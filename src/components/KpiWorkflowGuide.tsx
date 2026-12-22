import { ArrowRight, CheckCircle2, Lock, ShieldCheck, Users } from 'lucide-react';
import { useState } from 'react';
import {
  calculateObjectiveScoreFromRatio,
  calculateWeightedScore,
  getRatingCategory,
  RATING_SCALE,
} from '../utils/kpiEngine';
import { RatingLabel } from './RatingLabel';

interface KpiWorkflowGuideProps {
  onStartTracking: () => void;
  onOpenEmployeePortal: () => void;
  showManagerButton?: boolean;
  showEmployeeButton?: boolean;
}

export function KpiWorkflowGuide({
  onStartTracking,
  onOpenEmployeePortal,
  showManagerButton = true,
  showEmployeeButton = true,
}: KpiWorkflowGuideProps) {
  const [simActual, setSimActual] = useState(96);
  const [simTarget, setSimTarget] = useState(95);
  const [simWeight, setSimWeight] = useState(20);

  const simScore = calculateObjectiveScoreFromRatio(simActual, simTarget, 'higher_is_better');
  const simWeighted = calculateWeightedScore(simWeight, simScore);
  const simCategory = getRatingCategory(simScore);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Alur KPI Peran Terpisah & Panduan Penilaian Objektif
          </h1>
          <p className="text-sm text-slate-500 mt-1 max-w-2xl">
            Pembagian hak akses antara HR, Karyawan, dan Atasan agar setiap indikator dinilai berbasis bukti kerja nyata dan bebas dari bias subjektif.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {showEmployeeButton && (
            <button
              type="button"
              onClick={onOpenEmployeePortal}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
            >
              <span>Buka Panel Karyawan</span>
            </button>
          )}
          {showManagerButton && (
            <button
              type="button"
              onClick={onStartTracking}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors"
            >
              <span>Buka Panel Atasan</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* 3-Role Separation Flow */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-white border border-blue-200 rounded-xl p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-mono font-semibold text-blue-700">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>01. PANEL HR (MASTER) — INDIKATOR #1</span>
          </div>
          <h2 className="text-base font-semibold text-slate-900">
            Master Portal & Input Absensi Bulanan
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            HR adalah Master dari seluruh panel (dapat memantau Panel Atasan, Panel Karyawan, dan Master Divisi) serta memegang kendali tunggal Indikator #1 melalui input manual bulanan per triwulan.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-mono font-semibold text-slate-700">
            <Users className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
            <span>02. PANEL KARYAWAN — INDIKATOR #2</span>
          </div>
          <h2 className="text-base font-semibold text-slate-900">
            Upload Bukti Kerja & Turunan Indikator
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Karyawan fokus mengerjakan dan meng-upload realisasi beserta file/tautan bukti pada Indikator #2 (misalnya Brokerage Income, Hit Ratio, Offering/Closing Slip, atau SLA Klaim) sesuai turunan indikator divisinya.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-mono font-semibold text-emerald-700">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>03. PANEL ATASAN — INDIKATOR #3–#7</span>
          </div>
          <h2 className="text-base font-semibold text-slate-900">
            Verifikasi Bukti & Penilaian Terstruktur
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Atasan memverifikasi upload bukti kerja Karyawan, mengisi Pencapaian Perusahaan (#3) untuk semua karyawan dalam 1 klik, serta menilai aspek #4–#7 menggunakan kriteria checklist objektif sebelum menyetujui KPI.
          </p>
        </div>
      </section>

      {/* Fair Attendance Policy Guidance */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Mengapa Sakit & Cuti Tahunan Tidak Boleh Memotong KPI Kehadiran (#1)?
          </h2>
          <p className="text-sm text-slate-600 mt-1 leading-relaxed">
            Sakit (dengan surat/izin resmi) dan Cuti Tahunan adalah <strong>hak normatif karyawan</strong>, dan sakit tidak dapat diprediksi. Memotong nilai KPI karena sakit atau cuti berisiko mendorong karyawan tetap masuk saat sakit atau takut mengambil hak cutinya. Karena itu sistem menyediakan 2 mode yang bisa dipilih HR:
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
          <div className="bg-emerald-50/60 border border-emerald-200 rounded-lg p-4 space-y-1.5">
            <div className="font-semibold text-emerald-900">
              1. Mode Adil — Hak Sakit & Cuti Dilindungi (Direkomendasikan)
            </div>
            <p className="text-slate-700 leading-relaxed">
              Rumus: <span className="font-mono font-medium">(Hadir + Sakit Surat + Cuti Tahunan) ÷ Total Hari Kerja × 100% − (Terlambat × 0.5%)</span>.
              Dengan 23 hari kerja Oktober: <strong>22 Hadir + 1 Sakit (Surat Dokter) = 100.0%</strong>; sedangkan <strong>Sakit Tanpa Keterangan</strong> dan <strong>Alpha</strong> sama-sama memotong nilai (misal 22 Hadir + 1 Sakit Tanpa Keterangan = <strong>95.7%</strong>).
            </p>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-1.5">
            <div className="font-semibold text-slate-900">
              2. Mode Fisik Murni — Kehadiran Fisik di Kantor
            </div>
            <p className="text-slate-700 leading-relaxed">
              Rumus: <span className="font-mono font-medium">Hadir ÷ Total Hari Kerja × 100% − (Terlambat × 0.5%)</span>.
              Cocok hanya bila perusahaan ingin mengukur rasio kehadiran fisik murni (misal 22 ÷ 23 = 95.7%, atau 20 ÷ 23 = 87.0%). HR dapat mengganti mode ini kapan saja.
            </p>
          </div>
        </div>
      </section>

      {/* Expert Advice Section for #4, #5, and #7 */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Saran Praktis: Mengubah Indikator Subjektif (#4, #5, & #7) Menjadi Objektif
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Agar Atasan tidak menilai berdasarkan perasaan atau ingatan semata, gunakan metode berbasis bukti dan checklist Ya/Tidak berikut:
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2">
            <div className="text-sm font-semibold text-slate-900">
              Indikator #5: Kemampuan Bekerja Sama (Teamwork)
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Jangan beri angka kira-kira. Ubah menjadi <strong>4 kriteria bukti lintas divisi</strong>:
            </p>
            <ul className="space-y-1.5 text-sm text-slate-700">
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>SLA respon koordinasi antar divisi ≤ 1 hari kerja.</span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>Serah terima instruksi/dokumen ke divisi hilir lengkap tanpa revisi berulang.</span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>Minimal 2 rekan lintas divisi memberi konfirmasi kolaborasi baik (360° singkat).</span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>Hadir aktif & tepat waktu dalam rapat koordinasi mingguan/bulanan.</span>
              </li>
            </ul>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2">
            <div className="text-sm font-semibold text-slate-900">
              Indikator #4: Prosedur & Etika Profesional
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Gunakan prinsip <strong>Zero-Defect / Pengurangan Berbasis Insiden</strong>:
            </p>
            <ul className="space-y-1.5 text-sm text-slate-700">
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>Nilai awal 100% jika seluruh berkas placement/administrasi lengkap sebelum deadline.</span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>Potong otomatis 10% setiap ada temuan audit internal atau keterlambatan dokumen.</span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>Catatan pelanggaran etika/SOP harus disertai tanggal kejadian agar adil & terukur.</span>
              </li>
            </ul>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2">
            <div className="text-sm font-semibold text-slate-900">
              Indikator #7: Komunikasi & Koordinasi Antar Pihak
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Ukur melalui <strong>jejak komunikasi eksternal & internal</strong>, bukan kesan pribadi:
            </p>
            <ul className="space-y-1.5 text-sm text-slate-700">
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>Jumlah pertemuan/kunjungan rutin dengan ceding company & reinsurer tercapai.</span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>Nol komplain tertulis terkait keterlambatan respon dari partner atau regulator.</span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>Negosiasi term/kondisi atau tindak lanjut rapat terdokumentasi sebelum tenggat.</span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* Interactive Objective Calculator & Formula Reference */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Simulasi Rumus Objektif (Coba Ubah Angka)
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Lihat bagaimana capaian nyata langsung dikonversi ke Skor dan Nilai Akhir (Bobot × Skor)
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="sim-actual" className="block text-sm font-medium text-slate-700 mb-1">
                Realisasi
              </label>
              <input
                id="sim-actual"
                type="number"
                value={simActual}
                onChange={(e) => setSimActual(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label htmlFor="sim-target" className="block text-sm font-medium text-slate-700 mb-1">
                Target
              </label>
              <input
                id="sim-target"
                type="number"
                min="1"
                value={simTarget}
                onChange={(e) => setSimTarget(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label htmlFor="sim-weight" className="block text-sm font-medium text-slate-700 mb-1">
                Bobot (%)
              </label>
              <input
                id="sim-weight"
                type="number"
                min="1"
                max="100"
                value={simWeight}
                onChange={(e) =>
                  setSimWeight(Math.max(1, Math.min(100, Number(e.target.value) || 1)))
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 grid grid-cols-3 gap-4 items-center">
            <div>
              <div className="text-[11px] text-slate-500">Skor Indikator</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900">
                {simScore.toFixed(1)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Kontribusi Nilai Akhir</div>
              <div className="text-xl font-bold font-mono tabular-nums text-blue-700">
                {simWeighted.toFixed(2)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 mb-1">Kategori</div>
              <RatingLabel category={simCategory} compact />
            </div>
          </div>
        </section>

        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">
            Standar Skala Penilaian Kinerja Perusahaan
          </h2>
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 font-semibold">Rentang Skor</th>
                <th className="py-2 font-semibold">Kategori</th>
                <th className="py-2 font-semibold">Arti Penilaian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {RATING_SCALE.map((row) => (
                <tr key={row.range}>
                  <td className="py-2.5 font-mono tabular-nums font-semibold text-slate-900 pr-4">
                    {row.range}
                  </td>
                  <td className="py-2.5 font-medium text-slate-900 pr-4">{row.category}</td>
                  <td className="py-2.5 text-slate-600">{row.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}
