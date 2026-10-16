import React, { useState, useEffect } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { fetchAllDeeds } from '../../services/aktaService';
import { DEFAULT_DEED_CATEGORIES } from '../../core/config/constants';
import { Akta } from '../../types';
import { BarChart3, PieChart, Sparkles, Check, ArrowRight, Tag, BookOpen, Layers } from 'lucide-react';

export const AnalitikPage: React.FC = () => {
  const [deeds, setDeeds] = useState<Akta[]>([]);
  const [testTitle, setTestTitle] = useState('Akta Jual Beli Tanah dan Rumah Hak Milik No. 88');
  const [testResult, setTestResult] = useState<string>('');

  useEffect(() => {
    fetchAllDeeds().then(setDeeds);
  }, []);

  // Category distribution
  const categoryCounts: Record<string, number> = {};
  DEFAULT_DEED_CATEGORIES.forEach(c => {
    categoryCounts[c.name] = 0;
  });

  deeds.forEach(d => {
    const cat = d.jenis_akta || 'Lainnya';
    categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
  });

  const total = deeds.length || 1;

  // Keyword tester
  const runClassifier = (title: string) => {
    const lower = title.toLowerCase();
    for (const cat of DEFAULT_DEED_CATEGORIES) {
      if (cat.keywords.some(k => lower.includes(k))) {
        return cat.name;
      }
    }
    return 'Perjanjian & Kuasa (Fallback)';
  };

  useEffect(() => {
    setTestResult(runClassifier(testTitle));
  }, [testTitle]);

  const categoryColors = [
    'from-sky-500 to-indigo-600',
    'from-emerald-500 to-teal-600',
    'from-amber-500 to-orange-600',
    'from-purple-500 to-pink-600',
    'from-slate-500 to-slate-700'
  ];

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Title */}
      <div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 font-display flex items-center gap-2 tracking-tight">
          <span>Analitik Visual & Klasifikasi Cerdas Jenis Akta (FR-15 – FR-17)</span>
          <BarChart3 className="w-5 h-5 text-sky-600 dark:text-sky-400" />
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Klasifikasi pola berbasis kamus hukum notariat dan statistik distribusi akta (Lingkup Lanjutan Sprint 3).
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Distribution Chart (7 Columns) */}
        <div className="lg:col-span-7 p-6 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800/80">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 font-display">
                Distribusi Komposisi Akta di Ledger
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">Persentase per kategori akta hukum</p>
            </div>
            <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
              Total {deeds.length} Akta
            </span>
          </div>

          <div className="space-y-4 pt-1">
            {Object.entries(categoryCounts).map(([catName, count], idx) => {
              const percentage = Math.round((count / total) * 100);
              const colorGradient = categoryColors[idx % categoryColors.length];

              return (
                <div key={catName} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[280px]">
                      {catName}
                    </span>
                    <span className="font-mono text-slate-500 dark:text-slate-400 font-bold tabular-nums">
                      {count} akta ({percentage}%)
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full bg-gradient-to-r ${colorGradient} rounded-full transition-all duration-500`}
                      style={{ width: `${Math.max(percentage, count > 0 ? 4 : 0)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Pattern Matching Classifier Simulator (5 Columns) */}
        <div className="lg:col-span-5 p-6 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800/80">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 font-display flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>Penguji Pencocokan Pola (FR-15)</span>
            </h3>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
              Akurasi &ge; 60%
            </span>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Mesin pencocokan pola kata kunci mengevaluasi judul akta notariat secara deterministik seketika.
          </p>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Ketik Contoh Judul Akta:
            </label>
            <Input
              value={testTitle}
              onChange={(e) => setTestTitle(e.target.value)}
              placeholder="Ketik judul akta..."
            />
          </div>

          {/* Quick presets */}
          <div className="space-y-1.5">
            <span className="text-[11px] text-slate-400 font-medium">Coba Preset:</span>
            <div className="flex flex-wrap gap-1.5">
              {[
                'Akta Hibah Tanah Pekarangan',
                'Pendirian PT Cirebon Makmur Abadi',
                'Akta Jaminan Fidusia Sepeda Motor',
                'Surat Kuasa Mengurus Harta Waris'
              ].map(preset => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTestTitle(preset)}
                  className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {/* Predicted Result Card */}
          <div className="p-4 rounded-xl border border-sky-200/80 dark:border-sky-800/80 bg-gradient-to-r from-sky-50/70 to-indigo-50/40 dark:from-sky-950/40 dark:to-indigo-950/30 text-xs space-y-1.5">
            <span className="text-[10px] uppercase font-bold text-sky-700 dark:text-sky-300 tracking-wider">
              Kategori Terdeteksi Otomatis:
            </span>
            <p className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Tag className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>{testResult}</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
