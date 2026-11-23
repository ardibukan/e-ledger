// src/utils/evaluateDataset.test.ts
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { classifyNotaryDeed, ClassifierOptions } from './classifier';
import { NOTARY_DEED_DICTIONARY } from '../types/deedCat';

interface Row {
  title: string;
  labelId: string;
  labelGroup: string;
  alts: string[];
  expectMode: string;
  note: string;
  frequency: number;
}

function loadRows(): Row[] {
  const raw = fs.readFileSync(path.join(__dirname, 'labeled_titles.csv'), 'utf8');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim());
  const delim = lines[0].includes('\t') ? '\t' : ';';
  const header = lines[0].split(delim).map((h) => h.trim());
  const col = (name: string) => header.indexOf(name);

  const iTitle = col('title');
  const iLabel = col('label_id');
  const iGroup = col('label_group');
  const iAlt = col('alt_ids');
  const iExpect = col('expect');
  const iNote = col('note');
  const iFreq = col('frequency');

  return lines.slice(1).map((line) => {
    const c = line.split(delim);
    const freq = iFreq >= 0 ? parseInt((c[iFreq] ?? '').trim(), 10) : 1;
    return {
      title: (c[iTitle] ?? '').trim(),
      labelId: (c[iLabel] ?? '').trim(),
      labelGroup: (c[iGroup] ?? '').trim(),
      alts: (c[iAlt] ?? '').split('|').map((s) => s.trim()).filter(Boolean),
      expectMode: (c[iExpect] ?? '').trim(),
      note: iNote >= 0 ? (c[iNote] ?? '').trim() : '',
      frequency: Number.isFinite(freq) && freq > 0 ? freq : 1,
    };
  });
}

type Outcome =
  | 'AUTO_BENAR'
  | 'AUTO_SALAH'
  | 'AUTO_TERLARANG'
  | 'REVIEW_KANDIDAT_BENAR'
  | 'REVIEW_KANDIDAT_SALAH'
  | 'UNKNOWN_WAJAR'
  | 'UNKNOWN_LUPUT'
  | 'OUT_OF_SCOPE_BENAR'
  | 'OUT_OF_SCOPE_SALAH';

function evaluate(rows: Row[], options: ClassifierOptions = {}) {
  return rows.map((r) => {
    const res = classifyNotaryDeed(r.title, NOTARY_DEED_DICTIONARY, options);
    const predId = res.category?.id ?? '-';
    const predGroup = res.category?.dashboardGroup ?? '-';
    const hasLabel = r.labelId !== 'GAP' && r.labelId !== 'AMBIGU';
    const correct = hasLabel && (predId === r.labelId || r.alts.includes(predId));
    const altCorrect =
      hasLabel &&
      res.alternatives.some((a) => a.category.id === r.labelId || r.alts.includes(a.category.id));

    let outcome: Outcome;
    if (res.status === 'AUTO') {
      if (!correct) outcome = 'AUTO_SALAH';
      else if (r.expectMode === 'NO_AUTO') outcome = 'AUTO_TERLARANG';
      else outcome = 'AUTO_BENAR';
    } else if (res.status === 'REVIEW') {
      outcome = correct ? 'REVIEW_KANDIDAT_BENAR' : 'REVIEW_KANDIDAT_SALAH';
    } else if (res.status === 'OUT_OF_SCOPE') {
      outcome = hasLabel && r.expectMode === 'AUTO_OK' ? 'OUT_OF_SCOPE_SALAH' : 'OUT_OF_SCOPE_BENAR';
    } else {
      outcome = hasLabel && r.expectMode === 'AUTO_OK' ? 'UNKNOWN_LUPUT' : 'UNKNOWN_WAJAR';
    }

    return { r, res, predId, predGroup, hasLabel, correct, altCorrect, outcome };
  });
}

describe('Evaluasi dataset berlabel', () => {
  const rows = loadRows();
  const evals = evaluate(rows);

  it('memuat dataset dengan benar', () => {
    expect(rows.length).toBeGreaterThan(50);
    expect(rows.every((r) => r.title && r.labelId && r.frequency >= 1)).toBe(true);
  });

  it('setiap label_id dan alt_ids ada di kamus', () => {
    const ids = new Set(NOTARY_DEED_DICTIONARY.map((c) => c.id));
    const bad = rows.flatMap((r) =>
      [r.labelId, ...r.alts].filter((id) => id && !['GAP', 'AMBIGU'].includes(id) && !ids.has(id))
        .map((id) => `${r.title} -> ${id}`));
    expect(bad).toEqual([]);
  });

  it('mencetak metrik, confusion matrix, sweep ambang, dan menulis eval_results.csv', () => {
    const totalVol = rows.reduce((s, r) => s + r.frequency, 0);
    const byTitle: Record<string, number> = {};
    const byVol: Record<string, number> = {};
    for (const e of evals) {
      byTitle[e.outcome] = (byTitle[e.outcome] ?? 0) + 1;
      byVol[e.outcome] = (byVol[e.outcome] ?? 0) + e.r.frequency;
    }

    const autoRows = evals.filter((e) => e.res.status === 'AUTO');
    const autoOkT = autoRows.filter((e) => e.outcome === 'AUTO_BENAR').length;
    const autoOkV = autoRows.filter((e) => e.outcome === 'AUTO_BENAR').reduce((s, e) => s + e.r.frequency, 0);
    const autoV = autoRows.reduce((s, e) => s + e.r.frequency, 0);

    const labeled = evals.filter((e) => e.hasLabel && e.res.category);
    const groupOk = labeled.filter((e) => e.predGroup === e.r.labelGroup);
    const groupOkV = groupOk.reduce((s, e) => s + e.r.frequency, 0);
    const labeledV = labeled.reduce((s, e) => s + e.r.frequency, 0);

    const reviewRows = evals.filter((e) => e.res.status === 'REVIEW');
    const reviewTop3 = reviewRows.filter((e) => e.correct || e.altCorrect).length;

    console.log(`\nTotal judul unik: ${rows.length} | Total volume akta: ${totalVol}`);
    console.log('Distribusi (per judul):', byTitle);
    console.log('Distribusi (per volume):', byVol);
    console.log(`Presisi AUTO (judul)  : ${autoOkT}/${autoRows.length}`);
    console.log(`Presisi AUTO (volume) : ${autoOkV}/${autoV}`);
    console.log(`Akurasi grup (judul)  : ${groupOk.length}/${labeled.length} | (volume): ${groupOkV}/${labeledV}`);

    const labeledAll = evals.filter((e) => e.hasLabel);
    const predicted = labeledAll.filter((e) => e.res.category);
    const predictedOk = predicted.filter((e) => e.predGroup === e.r.labelGroup).length;
    console.log(`Cakupan prediksi (judul): ${predicted.length}/${labeledAll.length}`);
    console.log(`Akurasi grup | terprediksi : ${predictedOk}/${predicted.length}`);
    console.log(`Akurasi grup | seluruh berlabel (abstain = salah): ${predictedOk}/${labeledAll.length}`);

    console.log(`REVIEW dengan jawaban benar di top-3: ${reviewTop3}/${reviewRows.length}`);

    // Confusion matrix per grup (berbobot volume)
    const groups = ['CORP', 'FIN', 'OBL', 'PROP', 'FAM', 'LEGAL', 'RELAAS'];
    const matrix: Record<string, Record<string, number>> = {};
    for (const g of groups) {
      matrix[g] = Object.fromEntries([...groups, 'tanpa prediksi'].map((p) => [p, 0]));
    }
    for (const e of evals) {
      if (!e.hasLabel || !matrix[e.r.labelGroup]) continue;
      const col = e.res.category ? e.predGroup : 'tanpa prediksi';
      if (col in matrix[e.r.labelGroup]) matrix[e.r.labelGroup][col] += e.r.frequency;
    }
    console.log('\nConfusion matrix grup (volume akta):');
    console.table(matrix);

    // Penyapuan ambang
    const sweep: Record<string, string | number>[] = [];
    for (const minScore of [40, 50, 55, 60, 65]) {
      for (const minConf of [30, 40, 50, 60, 70, 80]) {
        const ev = evaluate(rows, { autoMinScore: minScore, autoMinConfidence: minConf });
        const a = ev.filter((e) => e.res.status === 'AUTO');
        const av = a.reduce((s, e) => s + e.r.frequency, 0);
        const wrongV = a.filter((e) => e.outcome !== 'AUTO_BENAR').reduce((s, e) => s + e.r.frequency, 0);
        sweep.push({
          autoMinScore: minScore,
          autoMinConfidence: minConf,
          'AUTO (volume)': av,
          'AUTO salah/terlarang (volume)': wrongV,
          'cakupan AUTO %': +((av / totalVol) * 100).toFixed(1),
        });
      }
    }
    console.log('\nPenyapuan ambang AUTO:');
    console.table(sweep);

    const outLines = ['title;label_id;pred_id;status;confidence_score;outcome;label_group;pred_group;frequency'];
    for (const e of evals) {
      outLines.push(
        [e.r.title, e.r.labelId, e.predId, e.res.status, e.res.confidence, e.outcome, e.r.labelGroup, e.predGroup, e.r.frequency].join(';')
      );
    }
    // fs.writeFileSync(path.join(__dirname, 'eval_results.csv'), outLines.join('\n'), 'utf8');
    if (process.env.WRITE_EVAL === '1') {
      const dir = path.join(process.cwd(), 'eval-output');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'eval_results.csv'), outLines.join('\n'), 'utf8');
    }
    console.log('DEBUG WRITE_EVAL:', JSON.stringify(process.env.WRITE_EVAL), 'CWD:', process.cwd());

    const review = evals
      .filter((e) => !['AUTO_BENAR', 'UNKNOWN_WAJAR', 'OUT_OF_SCOPE_BENAR'].includes(e.outcome))
      .map((e) => ({ judul: e.r.title.slice(0, 55), label: e.r.labelId, prediksi: e.predId, status: e.res.status, hasil: e.outcome, volume: e.r.frequency }));
    console.log('\nBaris yang perlu ditinjau:');
    console.table(review);
    expect(true).toBe(true);
  });

  // ------------------------- TES REGRESI -------------------------
  it('REGRESI: tidak ada AUTO yang salah atau terlarang', () => {
    const bad = evals.filter((e) => e.outcome === 'AUTO_SALAH' || e.outcome === 'AUTO_TERLARANG');
    expect(bad.map((e) => `${e.r.title} -> ${e.predId}`)).toEqual([]);
  });

  it('REGRESI: tidak ada judul yang salah masuk ke OUT_OF_SCOPE', () => {
    const bad = evals.filter((e) => e.outcome === 'OUT_OF_SCOPE_SALAH');
    expect(bad.map((e) => e.r.title)).toEqual([]);
  });

  it('REGRESI: cakupan AUTO benar (volume) minimal 94%', () => {
    const total = rows.reduce((s, r) => s + r.frequency, 0);
    const ok = evals.filter((e) => e.outcome === 'AUTO_BENAR').reduce((s, e) => s + e.r.frequency, 0);
    expect(ok / total).toBeGreaterThanOrEqual(0.94);
  });

  it('REGRESI: setiap REVIEW berlabel punya jawaban benar di kandidat utama atau alternatif', () => {
    const miss = evals.filter(
      (e) => e.res.status === 'REVIEW' && e.hasLabel && !(e.correct || e.altCorrect)
    );
    expect(miss.map((e) => e.r.title)).toEqual([]);
  });
});