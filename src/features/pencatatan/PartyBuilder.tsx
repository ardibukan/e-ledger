import React, { useState } from 'react';
import { Plus, Trash2, X, Users, UserPlus, Check, Copy, FileText, ChevronDown, ChevronUp, ShieldCheck } from 'lucide-react';

export interface PartyItem {
  id: string;
  name: string;
  hasQq?: boolean;
  qq?: string;
  approvals: string[]; // Supports multiple approvals per party (>1)
}

interface PartyBuilderProps {
  parties: PartyItem[];
  onChange: (parties: PartyItem[]) => void;
  compiledText: string;
  onCompiledTextChange?: (text: string) => void;
}

export function formatPartiesToLegalString(parties: PartyItem[]): string {
  const validParties = parties.filter(p => p.name.trim().length > 0);
  if (validParties.length === 0) return '';

  return validParties.map((party, index) => {
    let result = `${index + 1}. ${party.name.trim()}`;

    if (party.hasQq && party.qq && party.qq.trim()) {
      result += ` q.q. ${party.qq.trim()}`;
    }

    const validApprovals = (party.approvals || []).filter(a => a && a.trim().length > 0);
    if (validApprovals.length === 1) {
      result += `, dengan persetujuan ${validApprovals[0].trim()}`;
    } else if (validApprovals.length > 1) {
      const approvalList = validApprovals.map((app, aIdx) => `(${aIdx + 1}) ${app.trim()}`).join('; ');
      result += `, dengan persetujuan: ${approvalList}`;
    }

    return result;
  }).join(';\n');
}

export const PartyBuilder: React.FC<PartyBuilderProps> = ({
  parties,
  onChange,
  compiledText,
  onCompiledTextChange
}) => {
  const [isCopied, setIsCopied] = useState(false);
  const [showDirectEdit, setShowDirectEdit] = useState(false);

  // Update a single party's basic attribute
  const updatePartyField = (index: number, key: keyof PartyItem, value: any) => {
    const updated = parties.map((p, i) => (i === index ? { ...p, [key]: value } : p));
    onChange(updated);
  };

  // Add a new Party (iterative 1, 2, 3...)
  const handleAddParty = () => {
    const newId = `party-${Date.now()}-${parties.length + 1}`;
    onChange([
      ...parties,
      {
        id: newId,
        name: '',
        hasQq: false,
        qq: '',
        approvals: []
      }
    ]);
  };

  // Remove a party
  const handleRemoveParty = (index: number) => {
    if (parties.length <= 1) return;
    const updated = parties.filter((_, i) => i !== index);
    onChange(updated);
  };

  // Toggle or add Q.Q. for Party N
  const handleToggleQq = (index: number) => {
    const party = parties[index];
    const willHaveQq = !party.hasQq;
    const updated = parties.map((p, i) => {
      if (i === index) {
        return {
          ...p,
          hasQq: willHaveQq,
          qq: willHaveQq ? p.qq || '' : ''
        };
      }
      return p;
    });
    onChange(updated);
  };

  // Add an approval for Party N (support > 1 approvals!)
  const handleAddApproval = (index: number) => {
    const updated = parties.map((p, i) => {
      if (i === index) {
        return {
          ...p,
          approvals: [...(p.approvals || []), '']
        };
      }
      return p;
    });
    onChange(updated);
  };

  // Update a specific approval of Party N
  const handleUpdateApproval = (partyIndex: number, approvalIndex: number, value: string) => {
    const updated = parties.map((p, pIdx) => {
      if (pIdx === partyIndex) {
        const nextApprovals = [...(p.approvals || [])];
        nextApprovals[approvalIndex] = value;
        return { ...p, approvals: nextApprovals };
      }
      return p;
    });
    onChange(updated);
  };

  // Remove a specific approval of Party N
  const handleRemoveApproval = (partyIndex: number, approvalIndex: number) => {
    const updated = parties.map((p, pIdx) => {
      if (pIdx === partyIndex) {
        const nextApprovals = (p.approvals || []).filter((_, aIdx) => aIdx !== approvalIndex);
        return { ...p, approvals: nextApprovals };
      }
      return p;
    });
    onChange(updated);
  };

  const handleCopyCompiled = async () => {
    if (!compiledText) return;
    try {
      await navigator.clipboard.writeText(compiledText);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-4">
      {/* Header bar */}
      <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
              Format Penulisan Para Pihak <span className="text-rose-500">*</span>
            </label>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
              Iteratif & Multi-Persetujuan
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Setiap pihak memiliki entri terpisah, opsi Q.Q., dan dapat memiliki lebih dari satu (&gt;1) persetujuan.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowDirectEdit(!showDirectEdit)}
          className="text-xs text-sky-600 dark:text-sky-400 hover:underline flex items-center gap-1 font-medium cursor-pointer"
        >
          <FileText className="w-3.5 h-3.5" />
          <span>{showDirectEdit ? 'Tutup Edit Teks' : 'Lihat / Edit Teks Mentah'}</span>
        </button>
      </div>

      {/* Direct text editor toggle if needed */}
      {showDirectEdit && onCompiledTextChange && (
        <div className="p-3.5 rounded-xl border border-sky-200 dark:border-sky-900 bg-sky-50/50 dark:bg-sky-950/20 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-sky-900 dark:text-sky-300">
              Mode Edit Teks Langsung (Sinkronisasi Otomatis)
            </span>
            <span className="text-[10px] text-slate-400 font-mono">
              Gunakan pemisah titik-koma (;) antar pihak
            </span>
          </div>
          <textarea
            rows={3}
            value={compiledText}
            onChange={(e) => onCompiledTextChange(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 text-xs text-slate-900 dark:text-slate-100 font-mono"
            placeholder="1. Tuan Hendro Gunawan (Penjual); 2. Nyonya Siti Rahmawati (Pembeli)"
          />
        </div>
      )}

      {/* Iterative Party Cards */}
      <div className="space-y-3.5">
        {parties.map((party, pIdx) => {
          const partyNumber = pIdx + 1;
          const approvals = party.approvals || [];

          return (
            <div
              key={party.id || `party-${pIdx}`}
              className="p-4 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60 hover:border-slate-300 dark:hover:border-slate-700 transition-all space-y-3"
            >
              {/* Card top bar */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-lg bg-sky-600 text-white font-mono font-bold text-xs flex items-center justify-center shadow-2xs">
                    {partyNumber}
                  </span>
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100 font-display">
                    Pihak {partyNumber}
                  </span>
                  {party.hasQq && (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/60 dark:border-amber-800/60">
                      Q.Q. Aktif
                    </span>
                  )}
                  {approvals.length > 0 && (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-800/60">
                      {approvals.length} Persetujuan
                    </span>
                  )}
                </div>

                {parties.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveParty(pIdx)}
                    className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                    title={`Hapus Pihak ${partyNumber}`}
                    aria-label={`Hapus Pihak ${partyNumber}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Main Party Name Field */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Nama Penghadap / Pihak {partyNumber} <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={party.name}
                  onChange={(e) => updatePartyField(pIdx, 'name', e.target.value)}
                  placeholder={`Contoh: Tuan Hendro Gunawan, S.E. (${partyNumber === 1 ? 'Penjual' : partyNumber === 2 ? 'Pembeli' : 'Pihak Terkait'})`}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 shadow-2xs"
                  required
                />
              </div>

              {/* Action buttons to toggle Q.Q. or Add Approval */}
              <div className="flex items-center gap-2 flex-wrap pt-0.5">
                <button
                  type="button"
                  onClick={() => handleToggleQq(pIdx)}
                  className={`text-[11px] px-2.5 py-1 rounded-lg font-medium border transition-colors flex items-center gap-1 cursor-pointer ${
                    party.hasQq
                      ? 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700'
                      : 'bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-sky-400 hover:text-sky-600'
                  }`}
                >
                  <Plus className="w-3 h-3" />
                  <span>{party.hasQq ? 'Tutup Q.Q.' : '+ Tambah Q.Q. (Bertindak Atas Nama)'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleAddApproval(pIdx)}
                  className="text-[11px] px-2.5 py-1 rounded-lg font-medium border bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400 hover:text-indigo-600 dark:hover:border-indigo-600 dark:hover:text-indigo-300 transition-colors flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>+ Tambah Persetujuan Pihak {partyNumber} {approvals.length > 0 ? `(ke-${approvals.length + 1})` : ''}</span>
                </button>
              </div>

              {/* Conditional Q.Q. Field */}
              {party.hasQq && (
                <div className="p-3 rounded-xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-900/60 space-y-1.5 animate-in fade-in duration-150">
                  <div className="flex items-center justify-between">
                    <label className="block text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                      Q.Q. (Bertindak untuk dan atas nama):
                    </label>
                    <button
                      type="button"
                      onClick={() => handleToggleQq(pIdx)}
                      className="text-amber-600 hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-200 p-0.5 cursor-pointer"
                      title="Hapus Q.Q."
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={party.qq || ''}
                    onChange={(e) => updatePartyField(pIdx, 'qq', e.target.value)}
                    placeholder="Contoh: selaku Direktur Utama bertindak untuk dan atas nama PT Jaya Abadi Mandiri"
                    className="w-full rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                  />
                  <p className="text-[10px] text-amber-700/80 dark:text-amber-400">
                    Akan diformat: <em>{party.name || `Pihak ${partyNumber}`} q.q. [Q.Q.]</em>
                  </p>
                </div>
              )}

              {/* Multiple Approvals List for Party N (>1 support) */}
              {approvals.length > 0 && (
                <div className="p-3 rounded-xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-200/80 dark:border-indigo-900/60 space-y-2.5 animate-in fade-in duration-150">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                      <span>Daftar Persetujuan Pihak {partyNumber} ({approvals.length} persetujuan)</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleAddApproval(pIdx)}
                      className="text-[11px] text-indigo-700 dark:text-indigo-300 hover:underline flex items-center gap-1 font-semibold cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Tambah Persetujuan Lain</span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    {approvals.map((approvalText, aIdx) => (
                      <div key={aIdx} className="flex items-center gap-2">
                        <span className="text-[10px] font-mono font-semibold text-indigo-600 dark:text-indigo-400 w-16 shrink-0">
                          Persetujuan #{aIdx + 1}
                        </span>
                        <input
                          type="text"
                          value={approvalText}
                          onChange={(e) => handleUpdateApproval(pIdx, aIdx, e.target.value)}
                          placeholder={
                            aIdx === 0
                              ? 'Contoh: Persetujuan Istri Nyonya Siti Rahmawati'
                              : aIdx === 1
                              ? 'Contoh: Persetujuan Dewan Komisaris Tuan Bambang'
                              : 'Contoh: Persetujuan RUPS / Wali Pengampu'
                          }
                          className="flex-1 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveApproval(pIdx, aIdx)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors shrink-0 cursor-pointer"
                          title="Hapus persetujuan ini"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <p className="text-[10px] text-indigo-700/80 dark:text-indigo-400">
                    Otomatis diformat berurutan dengan tanda kurung (1), (2), dst. saat dikompilasi ke repertorium.
                  </p>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Button to add another Party */}
      <div className="flex items-center justify-between pt-1">
        <button
          type="button"
          onClick={handleAddParty}
          className="text-xs px-3.5 py-2 rounded-xl border border-dashed border-sky-300 dark:border-sky-700 bg-sky-50/60 dark:bg-sky-950/30 text-sky-700 dark:text-sky-300 hover:bg-sky-100/80 dark:hover:bg-sky-900/40 font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
        >
          <UserPlus className="w-4 h-4" />
          <span>+ Tambah Pihak Baru (Pihak {parties.length + 1})</span>
        </button>

        <span className="text-[11px] text-slate-400 font-mono">
          Total: {parties.length} Pihak terdaftar
        </span>
      </div>

      {/* Real-time compiled legal preview */}
      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            <span>Pratinjau Format Standar Akta &amp; Buku Repertorium:</span>
          </span>
          {compiledText && (
            <button
              type="button"
              onClick={handleCopyCompiled}
              className="text-[11px] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 flex items-center gap-1 font-mono cursor-pointer"
            >
              {isCopied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
              <span>{isCopied ? 'Tersalin' : 'Salin Teks'}</span>
            </button>
          )}
        </div>

        <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs font-mono text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed min-h-[42px]">
          {compiledText || (
            <span className="text-slate-400 italic">
              Nama para pihak yang Anda masukkan di atas akan otomatis diformat di sini...
            </span>
          )}
        </div>
      </div>
    </div>
  );
};