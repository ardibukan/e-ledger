import React, { useState } from 'react';
import { Plus, Trash2, X, Users, UserPlus, Check, Copy, FileText, ArrowDown } from 'lucide-react';

export interface PartyItem {
  id: string;
  primaryName: string;
  additionalMembers: string[]; // For handling multiple individuals/parties/persetujuan within Pihak N
  hasQq?: boolean;
  qq?: string; // Always formatted at the very end of Pihak N
}

interface PartyBuilderProps {
  parties: PartyItem[];
  onChange: (parties: PartyItem[]) => void;
  compiledText: string;
  onCompiledTextChange?: (text: string) => void;
}

/**
 * Formats parties into the exact notary legal format:
 * 1. Tuan Hendro Cahyono
 * Nyonya SITI RAHMAWATI
 * Tuan BAMBANG
 * Nona SIFA
 * q.q. PT. JAYA ABADI
 * 2. Tuan Pihak 2 dst
 */
export function formatPartiesToLegalString(parties: PartyItem[]): string {
  const validParties = parties.filter(
    (p) =>
      p.primaryName.trim().length > 0 ||
      (p.additionalMembers && p.additionalMembers.some((m) => m && m.trim().length > 0)) ||
      (p.hasQq && p.qq && p.qq.trim().length > 0)
  );

  if (validParties.length === 0) return '';

  return validParties
    .map((party, index) => {
      const lines: string[] = [];

      // 1. Primary Name with party numbering prefix (1., 2., etc.)
      const mainName = party.primaryName.trim();
      if (mainName) {
        lines.push(`${index + 1}. ${mainName}`);
      } else {
        lines.push(`${index + 1}.`);
      }

      // 2. Additional members / co-parties / persetujuan
      if (party.additionalMembers && party.additionalMembers.length > 0) {
        party.additionalMembers.forEach((member) => {
          if (member && member.trim()) {
            lines.push(member.trim());
          }
        });
      }

      // 3. Q.Q. is ALWAYS positioned at the very end of Pihak N
      if (party.hasQq && party.qq && party.qq.trim()) {
        const rawQq = party.qq.trim();
        if (rawQq.toLowerCase().startsWith('q.q.')) {
          lines.push(rawQq);
        } else {
          lines.push(`q.q. ${rawQq}`);
        }
      }

      return lines.join('\n');
    })
    .join('\n');
}

export const PartyBuilder: React.FC<PartyBuilderProps> = ({
  parties,
  onChange,
  compiledText,
  onCompiledTextChange,
}) => {
  const [isCopied, setIsCopied] = useState(false);
  const [showDirectEdit, setShowDirectEdit] = useState(false);

  // Update primary name of Party N
  const updatePrimaryName = (index: number, val: string) => {
    const updated = parties.map((p, i) => (i === index ? { ...p, primaryName: val } : p));
    onChange(updated);
  };

  // Add a new Party (1, 2, 3...)
  const handleAddParty = () => {
    const newId = `party-${Date.now()}-${parties.length + 1}`;
    onChange([
      ...parties,
      {
        id: newId,
        primaryName: '',
        additionalMembers: [],
        hasQq: false,
        qq: '',
      },
    ]);
  };

  // Remove a party
  const handleRemoveParty = (index: number) => {
    if (parties.length <= 1) return;
    const updated = parties.filter((_, i) => i !== index);
    onChange(updated);
  };

  // Add an additional person / persetujuan under Party N
  const handleAddMember = (partyIndex: number) => {
    const updated = parties.map((p, i) => {
      if (i === partyIndex) {
        return {
          ...p,
          additionalMembers: [...(p.additionalMembers || []), ''],
        };
      }
      return p;
    });
    onChange(updated);
  };

  // Update an additional person / persetujuan under Party N
  const handleUpdateMember = (partyIndex: number, memberIndex: number, val: string) => {
    const updated = parties.map((p, i) => {
      if (i === partyIndex) {
        const nextMembers = [...(p.additionalMembers || [])];
        nextMembers[memberIndex] = val;
        return { ...p, additionalMembers: nextMembers };
      }
      return p;
    });
    onChange(updated);
  };

  // Remove an additional person / persetujuan under Party N
  const handleRemoveMember = (partyIndex: number, memberIndex: number) => {
    const updated = parties.map((p, i) => {
      if (i === partyIndex) {
        const nextMembers = (p.additionalMembers || []).filter((_, idx) => idx !== memberIndex);
        return { ...p, additionalMembers: nextMembers };
      }
      return p;
    });
    onChange(updated);
  };

  // Toggle Q.Q. for Party N
  const handleToggleQq = (partyIndex: number) => {
    const updated = parties.map((p, i) => {
      if (i === partyIndex) {
        const willHaveQq = !p.hasQq;
        return {
          ...p,
          hasQq: willHaveQq,
          qq: willHaveQq ? p.qq || '' : '',
        };
      }
      return p;
    });
    onChange(updated);
  };

  // Update Q.Q. text
  const handleUpdateQq = (partyIndex: number, val: string) => {
    const updated = parties.map((p, i) => (i === partyIndex ? { ...p, qq: val } : p));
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

  const handleToggleDirectEdit = () => {
    if (!showDirectEdit && (!compiledText || !compiledText.trim())) {
      const formatted = formatPartiesToLegalString(parties);
      if (onCompiledTextChange && formatted) {
        onCompiledTextChange(formatted);
      }
    }
    setShowDirectEdit(!showDirectEdit);
  };

  return (
    <div className="space-y-4">
      {/* Header bar */}
      <div className="flex items-center justify-between pb-2 gap-3 border-b border-slate-100 dark:border-slate-800">
        <div className="min-w-0 flex-1">
          <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
            Para Pihak <span className="text-rose-500">*</span>
          </label>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
            {showDirectEdit 
              ? 'Mode Edit Teks Langsung aktif: Field pihak disembunyikan. Ketik atau tempel para pihak secara bebas.' 
              : 'Pihak 1 dapat memuat banyak nama/anggota/persetujuan. Q.Q. selalu diletakkan di baris paling akhir pihak bersangkutan.'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleToggleDirectEdit}
          className="text-xs px-2.5 py-1 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/60 flex items-center gap-1.5 font-medium cursor-pointer transition-colors mt-0.5 sm:mt-0"
          title={showDirectEdit ? 'Beralih ke tampilan form terstruktur' : 'Beralih ke mode edit teks mentah langsung'}
        >
          <FileText className="w-3.5 h-3.5 shrink-0" />
          <span className="text-[11px] font-medium ">{showDirectEdit ? 'Input Field' : 'Edit Teks'}</span>
        </button>
      </div>

      {/* Mode 1: Direct Text Editor (Field pihak disembunyikan saat aktif) */}
      {showDirectEdit ? (
        <div className="p-4 rounded-xl border border-sky-300 dark:border-sky-800 bg-sky-50/40 dark:bg-sky-950/20 space-y-3 animate-in fade-in duration-150">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-sky-950 dark:text-sky-200 flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>Input Teks Langsung</span>
            </span>
            <span className="text-[10px] text-slate-400 font-mono">
              Pisahkan pihak dengan nomor (1., 2., dst.)
            </span>
          </div>

          <textarea
            rows={7}
            value={compiledText}
            onChange={(e) => onCompiledTextChange && onCompiledTextChange(e.target.value)}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-xs sm:text-sm text-slate-900 dark:text-slate-100 font-mono leading-relaxed placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 shadow-2xs"
            placeholder={`1. Tuan Hendro Cahyono\nNyonya SITI RAHMAWATI\nTuan BAMBANG\nNona SIFA\nq.q. PT. JAYA ABADI\n2. Tuan Pihak 2 dst`}
          />

          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Siap disimpan: Anda dapat langsung klik tombol <strong>Alokasikan &amp; Simpan</strong> di bawah.</span>
            {compiledText && (
              <button
                type="button"
                onClick={handleCopyCompiled}
                className="text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 flex items-center gap-1 font-mono cursor-pointer"
              >
                {isCopied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                <span>{isCopied ? 'Tersalin' : 'Salin Teks'}</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        /* Mode 2: Structured Field Builder */
        <>
          {/* Iterative Party Groups */}
          <div className="space-y-4">
            {parties.map((party, pIdx) => {
              const partyNumber = pIdx + 1;
              const additional = party.additionalMembers || [];

          return (
            <div
              key={party.id || `party-${pIdx}`}
              className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 space-y-3"
            >
              {/* Party Group Header */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-lg bg-sky-600 text-white font-mono font-bold text-xs flex items-center justify-center shadow-2xs">
                    {partyNumber}
                  </span>
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100 font-display">
                    Pihak {partyNumber}
                  </span>
                  {additional.length > 0 && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-800/60">
                      +{additional.length} Anggota / Persetujuan
                    </span>
                  )}
                  {party.hasQq && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/60 dark:border-amber-800/60">
                      Q.Q. di Baris Akhir
                    </span>
                  )}
                </div>

                {parties.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveParty(pIdx)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                    title={`Hapus Pihak ${partyNumber}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Main / First Person of Pihak N */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Nama Penghadap Utama (Baris 1 Pihak {partyNumber}) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={party.primaryName}
                  onChange={(e) => updatePrimaryName(pIdx, e.target.value)}
                  placeholder={
                    partyNumber === 1
                      ? 'Contoh: Tuan Hendro Cahyono'
                      : 'Contoh: Tuan Pihak 2 dst'
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 shadow-2xs"
                />
              </div>

              {/* Additional Members / Persetujuan (Multiple individuals in Pihak N) */}
              {additional.length > 0 && (
                <div className="space-y-2 pt-1 pl-3 border-l-2 border-indigo-200 dark:border-indigo-800/80">
                  <span className="text-[11px] font-semibold text-indigo-900 dark:text-indigo-300 block">
                    Anggota Tambahan / Pihak Bersama / Persetujuan (Pihak {partyNumber}):
                  </span>

                  {additional.map((memberText, mIdx) => (
                    <div key={mIdx} className="flex items-center gap-2">
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">
                        {mIdx + 2}:
                      </span>
                      <input
                        type="text"
                        value={memberText}
                        onChange={(e) => handleUpdateMember(pIdx, mIdx, e.target.value)}
                        placeholder={
                          mIdx === 0
                            ? 'Contoh: Nyonya SITI RAHMAWATI'
                            : mIdx === 1
                            ? 'Contoh: Tuan BAMBANG'
                            : 'Contoh: Nona SIFA'
                        }
                        className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveMember(pIdx, mIdx)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors shrink-0 cursor-pointer"
                        title="Hapus baris ini"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Q.Q. Field (Always at the very end of Pihak N) */}
              {party.hasQq && (
                <div className="p-3 rounded-xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 space-y-1.5 animate-in fade-in duration-150">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                      <ArrowDown className="w-3 h-3 text-amber-600" />
                      <span>Baris Akhir Pihak {partyNumber}: Q.Q. (Bertindak Atas Nama)</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleQq(pIdx)}
                      className="text-amber-600 hover:text-amber-800 dark:text-amber-400 p-0.5 cursor-pointer"
                      title="Hapus Q.Q."
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-amber-800 dark:text-amber-300 shrink-0">
                      q.q.
                    </span>
                    <input
                      type="text"
                      value={party.qq || ''}
                      onChange={(e) => handleUpdateQq(pIdx, e.target.value)}
                      placeholder="Contoh: PT. JAYA ABADI"
                      className="flex-1 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                    />
                  </div>
                </div>
              )}

              {/* Action Buttons for Pihak N */}
              <div className="flex items-center gap-2 flex-wrap pt-1">
                <button
                  type="button"
                  onClick={() => handleAddMember(pIdx)}
                  className="text-[11px] px-2.5 py-1 rounded-lg font-medium border bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400 hover:text-indigo-600 dark:hover:border-indigo-600 dark:hover:text-indigo-300 transition-colors flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>+ Tambah Anggota / Persetujuan (Pihak {partyNumber})</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleQq(pIdx)}
                  className={`text-[11px] px-2.5 py-1 rounded-lg font-medium border transition-colors flex items-center gap-1 cursor-pointer ${
                    party.hasQq
                      ? 'bg-amber-100/70 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700'
                      : 'bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-400 hover:text-amber-600'
                  }`}
                >
                  <Plus className="w-3 h-3" />
                  <span>{party.hasQq ? 'Tutup Q.Q.' : '+ Tambah Q.Q. di Baris Akhir'}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Button to Add Next Party (Pihak 2, 3...) */}
      <div className="flex items-center justify-between pt-1">
        <button
          type="button"
          onClick={handleAddParty}
          className="text-xs px-3.5 py-2 rounded-xl border border-dashed border-sky-300 dark:border-sky-700 bg-sky-50/60 dark:bg-sky-950/30 text-sky-700 dark:text-sky-300 hover:bg-sky-100/80 dark:hover:bg-sky-900/40 font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
        >
          <UserPlus className="w-4 h-4" />
          <span>Tambah Pihak {parties.length + 1}</span>
        </button>

        <span className="text-[11px] text-slate-400 font-mono">
          Total: {parties.length} Kelompok Pihak
        </span>
      </div>

      {/* Real-time Formatted Legal Preview */}
      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            <span>Hasil Format Akta &amp; Repertorium:</span>
          </span>
          {compiledText && (
            <button
              type="button"
              onClick={handleCopyCompiled}
              className="text-[11px] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 flex items-center gap-1 font-mono cursor-pointer"
            >
              {isCopied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
              <span>{isCopied ? 'Tersalin' : 'Salin'}</span>
            </button>
          )}
        </div>

        <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs font-mono text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed min-h-[56px]">
          {compiledText || (
            <span className="text-slate-400 italic">
              Contoh format yang akan dihasilkan:
              {`\n1. Tuan Hendro Cahyono\nNyonya SITI RAHMAWATI\nTuan BAMBANG\nNona SIFA\nq.q. PT. JAYA ABADI\n2. Tuan Pihak 2 dst`}
            </span>
          )}
        </div>
      </div>
      </>
      )}
    </div>
  );
};