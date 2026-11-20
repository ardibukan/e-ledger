
import React, { useState, useMemo, useId } from 'react';
import {
  TrendingUp,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  Info
} from 'lucide-react';
import { Akta } from '../../types';
import { BULAN_INDO, parseDateIdToIso } from '../../utils/dateFormatter';

interface DeedTrendChartProps {
  deeds: Akta[];
  isLoading?: boolean;
}

type TrendRangeMode = '7D' | '4W' | '6M';

interface TrendPoint {
  key: string;
  label: string;
  subLabel?: string;
  total: number;
}

interface TrendData {
  points: TrendPoint[];
  totalVolume: number;
  avgVolume: number;
  maxVal: number;
  peakPoint: TrendPoint | null;
  growthDelta: number;
  growthPct: number | null;
}

const DAY_NAMES = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

const formatDateKey = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
};

const formatDateRange = (start: Date, end: Date): string => {
  return `${start.getDate()}/${start.getMonth() + 1} - ${end.getDate()}/${end.getMonth() + 1}`;
};

export const DeedTrendChart: React.FC<DeedTrendChartProps> = ({
  deeds,
  isLoading = false
}) => {
  const [rangeMode, setRangeMode] = useState<TrendRangeMode>('7D');
  const [hoveredPoint, setHoveredPoint] = useState<TrendPoint | null>(null);
  const [selectedPoint, setSelectedPoint] = useState<TrendPoint | null>(null);

  // ID unik untuk mencegah benturan SVG gradient
  const gradientId = useId().replace(/:/g, '');

  // Agregasi data dan perhitungan statistik
  const trendData = useMemo<TrendData>(() => {
    const now = new Date();
    const points: TrendPoint[] = [];

    // Agregasi seluruh akta hanya satu kali.
    // Format tanggal diseragamkan menjadi YYYY-MM-DD.
    const countsByDay = new Map<string, number>();

    deeds.forEach((item) => {
      if (!item.tanggal_akta) return;

      const iso = parseDateIdToIso(item.tanggal_akta);

      if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;

      countsByDay.set(
        iso,
        (countsByDay.get(iso) || 0) + 1
      );
    });

    // Agregasi bulanan dari data harian.
    const countsByMonth = new Map<string, number>();

    countsByDay.forEach((count, dateKey) => {
      const monthKey = dateKey.slice(0, 7);

      countsByMonth.set(
        monthKey,
        (countsByMonth.get(monthKey) || 0) + count
      );
    });

    if (rangeMode === '7D') {
      // 7 hari kalender terakhir, termasuk hari ini.
      for (let i = 6; i >= 0; i--) {
        const date = new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate() - i
        );

        const iso = formatDateKey(date);

        points.push({
          key: iso,
          label: `${date.getDate()} ${BULAN_INDO[date.getMonth()]?.substring(0, 3) || ''}`,
          subLabel: DAY_NAMES[date.getDay()],
          total: countsByDay.get(iso) || 0
        });
      }
    } else if (rangeMode === '4W') {
      // Empat minggu kalender: Senin sampai Minggu.
      // Minggu terakhir merupakan minggu berjalan.

      const currentWeekStart = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate()
      );

      // Menggeser tanggal ke hari Senin minggu berjalan.
      const daysSinceMonday = (currentWeekStart.getDay() + 6) % 7;

      currentWeekStart.setDate(
        currentWeekStart.getDate() - daysSinceMonday
      );

      for (let i = 3; i >= 0; i--) {
        const startDay = new Date(currentWeekStart);
        startDay.setDate(startDay.getDate() - i * 7);

        const endDay = new Date(startDay);
        endDay.setDate(endDay.getDate() + 6);

        const startIso = formatDateKey(startDay);
        const endIso = formatDateKey(endDay);

        let total = 0;

        // Menghitung volume dalam rentang minggu.
        for (let day = 0; day < 7; day++) {
          const date = new Date(startDay);
          date.setDate(startDay.getDate() + day);

          total += countsByDay.get(formatDateKey(date)) || 0;
        }

        const label =
          i === 0
            ? 'Mgg Ini'
            : i === 1
              ? '1 Mgg Lalu'
              : `${i} Mgg Lalu`;

        points.push({
          key: `W-${startIso}-${endIso}`,
          label,
          subLabel: formatDateRange(startDay, endDay),
          total
        });
      }
    } else {
      // Enam bulan kalender terakhir, termasuk bulan berjalan.
      for (let i = 5; i >= 0; i--) {
        const date = new Date(
          now.getFullYear(),
          now.getMonth() - i,
          1
        );

        const year = date.getFullYear();
        const month = date.getMonth();
        const periodKey = `${year}-${String(month + 1).padStart(2, '0')}`;

        const monthName = BULAN_INDO[month]?.substring(0, 3) || '';

        points.push({
          key: periodKey,
          label: `${monthName} '${String(year).slice(-2)}`,
          subLabel: BULAN_INDO[month],
          total: countsByMonth.get(periodKey) || 0
        });
      }
    }

    // Statistik agregat.
    const totalVolume = points.reduce(
      (acc, point) => acc + point.total,
      0
    );

    const avgVolume = points.length > 0
      ? Number((totalVolume / points.length).toFixed(1))
      : 0;

    const maxVal = Math.max(
      ...points.map((point) => point.total),
      0
    );

    const peakPoint = maxVal > 0
      ? points.find((point) => point.total === maxVal) || null
      : null;

    // Perbandingan periode terakhir dengan periode sebelumnya.
    const previousVal = points[points.length - 2]?.total ?? 0;
    const currentVal = points[points.length - 1]?.total ?? 0;

    const growthDelta = currentVal - previousVal;

    // Persentase tidak didefinisikan apabila basis pembanding nol.
    const growthPct = previousVal > 0
      ? Math.round((growthDelta / previousVal) * 100)
      : null;

    return {
      points,
      totalVolume,
      avgVolume,
      maxVal,
      peakPoint,
      growthDelta,
      growthPct
    };
  }, [deeds, rangeMode]);

  // Reset pilihan titik ketika rentang waktu berubah.
  const handleRangeChange = (mode: TrendRangeMode) => {
    setRangeMode(mode);
    setHoveredPoint(null);
    setSelectedPoint(null);
  };

  if (isLoading) {
    return (
      <div className="h-72 bg-slate-100 dark:bg-slate-800/40 rounded-xl animate-pulse" />
    );
  }

  const {
    points,
    totalVolume,
    avgVolume,
    maxVal,
    peakPoint,
    growthDelta,
    growthPct
  } = trendData;

  const hasData = totalVolume > 0;

  // Titik yang ditampilkan pada panel interaksi.
  const activePoint = hoveredPoint || selectedPoint;

  // Konfigurasi SVG.
  const svgWidth = 760;
  const svgHeight = 220;

  const paddingLeft = 45;
  const paddingRight = 45;
  const paddingTop = 25;
  const paddingBottom = 40;

  const usableWidth = svgWidth - paddingLeft - paddingRight;
  const usableHeight = svgHeight - paddingTop - paddingBottom;

  const yDomainMax = Math.max(Math.ceil(maxVal * 1.25), 4);

  const getX = (index: number) => {
    if (points.length <= 1) {
      return paddingLeft + usableWidth / 2;
    }

    return paddingLeft + (index / (points.length - 1)) * usableWidth;
  };

  const getY = (value: number) => {
    const normalized = Math.min(
      Math.max(value / yDomainMax, 0),
      1
    );

    return paddingTop + usableHeight - normalized * usableHeight;
  };

  const svgCoords = points.map((point, index) => ({
    x: getX(index),
    y: getY(point.total),
    point
  }));

  const linePath = svgCoords.reduce(
    (path, coordinate, index) =>
      `${path} ${index === 0 ? 'M' : 'L'} ${coordinate.x} ${coordinate.y}`,
    ''
  );

  const areaPath = svgCoords.length > 0
    ? `${linePath} L ${svgCoords[svgCoords.length - 1].x} ${paddingTop + usableHeight} L ${svgCoords[0].x} ${paddingTop + usableHeight} Z`
    : '';

  const avgY = getY(avgVolume);

  const handlePointKeyDown = (
    event: React.KeyboardEvent<SVGGElement>,
    point: TrendPoint
  ) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();

      setSelectedPoint((current) =>
        current?.key === point.key ? null : point
      );
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl p-5 border border-slate-200 dark:border-slate-800 shadow-xs space-y-5">

      {/* Header & Filter Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
              <TrendingUp className="w-4 h-4" />
            </div>

            <div>
              <h2 className="text-lg sm:text-xl font-medium text-slate-900 dark:text-white flex items-center gap-2">
                Tren Pembuatan Akta
              </h2>

              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Diagram garis volume pencatatan akta berdasarkan periode waktu
              </p>
            </div>
          </div>
        </div>

        {/* Range Segmented Controls */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg border border-slate-200/80 dark:border-slate-700/60 self-start sm:self-auto max-w-full flex-wrap sm:flex-nowrap">          {([
          { value: '7D', label: '7 Hari Terakhir' },
          { value: '4W', label: '4 Minggu Terakhir' },
          { value: '6M', label: '6 Bulan Terakhir' }
        ] as const).map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => handleRangeChange(option.value)}
            aria-pressed={rangeMode === option.value}
            className={`flex-1 sm:flex-none px-2 sm:px-3 py-1.5 text-[10px] sm:text-xs font-medium rounded-md transition-all cursor-pointer whitespace-nowrap ${rangeMode === option.value
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
          >
            {option.label}
          </button>
        ))}
        </div>
      </div>

      {/* KPI Highlights */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-3 px-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 text-xs">

        {/* Total Volume */}
        <div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
            Total Periode Ini
          </span>

          <span className="text-base font-bold text-slate-900 dark:text-white font-mono tabular-nums">
            {totalVolume}
            <span className="text-xs font-normal text-slate-500 ml-1">
              akta
            </span>
          </span>
        </div>

        {/* Average */}
        <div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
            Rata-rata per Titik
          </span>

          <span className="text-base font-bold text-indigo-600 dark:text-indigo-400 font-mono tabular-nums">
            {avgVolume.toFixed(1)}
            <span className="text-xs font-normal text-slate-500 ml-1">
              akta
            </span>
          </span>
        </div>

        {/* Peak */}
        <div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
            Puncak Tertinggi (Peak)
          </span>

          <span className="text-base font-bold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">
            {peakPoint ? `${peakPoint.total} akta` : '0 akta'}
          </span>

          {peakPoint && (
            <span className="text-[10px] text-slate-400 block truncate">
              ({peakPoint.label})
            </span>
          )}
        </div>

        {/* Period Comparison */}
        <div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
            Perubahan Volume
          </span>

          <div className="flex flex-wrap items-center gap-1 font-bold font-mono tabular-nums">

            {growthDelta > 0 ? (
              <span className="text-emerald-600 dark:text-emerald-400 flex items-center">
                <ArrowUpRight className="w-3.5 h-3.5" />
                {growthPct !== null ? `+${growthPct}%` : 'Baru'}
              </span>
            ) : growthDelta < 0 ? (
              <span className="text-amber-600 dark:text-amber-400 flex items-center">
                <ArrowDownRight className="w-3.5 h-3.5" />
                {growthPct !== null ? `${growthPct}%` : '−'}
              </span>
            ) : (
              <span className="text-slate-600 dark:text-slate-400 flex items-center">
                <Minus className="w-3.5 h-3.5" />
                Stabil
              </span>
            )}

            <span className="text-[10px] font-normal text-slate-400 ml-1">
              {growthDelta > 0
                ? `+${growthDelta} akta`
                : growthDelta < 0
                  ? `${growthDelta} akta`
                  : '0 akta'}
            </span>
          </div>
        </div>
      </div>

      {/* SVG Line Chart */}
      <div className="relative pt-2">

        {hasData ? (
          <div className="w-full overflow-x-auto overflow-y-hidden">
            <svg
              className="w-full min-w-[560px] h-56 sm:h-64"
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              preserveAspectRatio="xMidYMid meet"
              role="img"
              aria-label={`Grafik tren pembuatan akta. Total ${totalVolume} akta dalam periode yang dipilih.`}
            >
              <defs>
                <linearGradient
                  id={gradientId}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor="#6366f1" stopOpacity="0.28" />
                  <stop offset="70%" stopColor="#6366f1" stopOpacity="0.05" />
                  <stop offset="100%" stopColor="#6366f1" stopOpacity="0" />
                </linearGradient>
              </defs>

              {/* Horizontal Gridlines */}
              {[0, 0.25, 0.5, 0.75, 1].map((ratio, index) => {
                const y = paddingTop + usableHeight * (1 - ratio);
                const value = Math.round(yDomainMax * ratio);

                return (
                  <g key={index}>
                    <line
                      x1={paddingLeft - 10}
                      y1={y}
                      x2={svgWidth - paddingRight + 10}
                      y2={y}
                      stroke="currentColor"
                      className="text-slate-100 dark:text-slate-800"
                      strokeDasharray="3 3"
                    />

                    <text
                      x={paddingLeft - 15}
                      y={y + 3.5}
                      textAnchor="end"
                      className="text-[10px] fill-slate-400 dark:fill-slate-500 font-mono tabular-nums"
                    >
                      {value}
                    </text>
                  </g>
                );
              })}

              {/* Average Reference Line */}
              {avgVolume > 0 && (
                <g>
                  <line
                    x1={paddingLeft}
                    y1={avgY}
                    x2={svgWidth - paddingRight}
                    y2={avgY}
                    stroke="#f59e0b"
                    strokeWidth="1.25"
                    strokeDasharray="4 4"
                    opacity="0.8"
                  />

                  <text
                    x={svgWidth - paddingRight}
                    y={avgY - 5}
                    textAnchor="end"
                    className="text-[9px] fill-amber-600 dark:fill-amber-400 font-mono font-medium"
                  >
                    Rata-rata: {avgVolume.toFixed(1)}
                  </text>
                </g>
              )}

              {/* Area Gradient */}
              {areaPath && (
                <path
                  d={areaPath}
                  fill={`url(#${gradientId})`}
                />
              )}

              {/* Main Trend Line */}
              {linePath && (
                <path
                  d={linePath}
                  fill="none"
                  stroke="#6366f1"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="transition-all duration-300"
                />
              )}

              {/* Interactive Data Points */}
              {svgCoords.map(({ x, y, point }) => {
                const isActive = activePoint?.key === point.key;

                return (
                  <g
                    key={point.key}
                    role="button"
                    tabIndex={0}
                    aria-label={`${point.label}, ${point.subLabel || ''}: ${point.total} akta`}
                    aria-pressed={selectedPoint?.key === point.key}
                    className="cursor-pointer outline-none"
                    onMouseEnter={() => setHoveredPoint(point)}
                    onMouseLeave={() => setHoveredPoint(null)}
                    onFocus={() => setHoveredPoint(point)}
                    onBlur={() => setHoveredPoint(null)}
                    onClick={() => {
                      setSelectedPoint((current) =>
                        current?.key === point.key ? null : point
                      );
                    }}
                    onKeyDown={(event) => handlePointKeyDown(event, point)}
                  >
                    {/* Invisible interaction hitbox */}
                    <circle
                      cx={x}
                      cy={y}
                      r="14"
                      fill="transparent"
                    />

                    {/* Active Ring */}
                    {isActive && (
                      <circle
                        cx={x}
                        cy={y}
                        r="9"
                        fill="#6366f1"
                        opacity="0.2"
                      />
                    )}

                    {/* Data Point */}
                    <circle
                      cx={x}
                      cy={y}
                      r={isActive ? 6 : 4}
                      fill={isActive ? '#4f46e5' : '#6366f1'}
                      className="stroke-white dark:stroke-slate-900 transition-all"
                      strokeWidth="2.5"
                    />

                    {/* Value Label */}
                    <text
                      x={x}
                      y={y - 9}
                      textAnchor="middle"
                      className={`text-[10px] font-mono tabular-nums font-bold ${isActive
                        ? 'fill-indigo-600 dark:fill-indigo-400'
                        : 'fill-slate-700 dark:fill-slate-300'
                        }`}
                    >
                      {point.total}
                    </text>

                    {/* X Axis Label */}
                    <text
                      x={x}
                      y={svgHeight - 18}
                      textAnchor="middle"
                      className={`text-[10px] font-semibold ${isActive
                        ? 'fill-indigo-600 dark:fill-indigo-400'
                        : 'fill-slate-500 dark:fill-slate-400'
                        }`}
                    >
                      {point.label}
                    </text>

                    {/* X Axis Sub-label */}
                    {point.subLabel && (
                      <text
                        x={x}
                        y={svgHeight - 6}
                        textAnchor="middle"
                        className="text-[9px] fill-slate-400 dark:fill-slate-500"
                      >
                        {point.subLabel}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        ) : (
          /* Empty State */
          <div className="h-56 sm:h-64 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/20">
            <div className="p-3 rounded-full bg-slate-100 dark:bg-slate-800 mb-3">
              <TrendingUp className="w-6 h-6 text-slate-400" />
            </div>

            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              Belum Ada Data Akta
            </p>

            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 text-center px-4">
              Tidak terdapat pencatatan akta dalam rentang waktu yang dipilih.
            </p>
          </div>
        )}
      </div>

      {/* Interactive Detail Panel & Legend */}
      <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">

        {/* Point Detail */}
        <div className="flex-1 min-w-0">
          {activePoint ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                Periode:{' '}
                <strong className="text-indigo-600 dark:text-indigo-400">
                  {activePoint.label}
                  {activePoint.subLabel && ` (${activePoint.subLabel})`}
                </strong>
              </span>

              <span className="text-slate-400">·</span>

              <span className="text-slate-600 dark:text-slate-300">
                Total:{' '}
                <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                  {activePoint.total} Akta
                </strong>
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
              <Info className="w-3.5 h-3.5 text-indigo-500 shrink-0" />

              <span>
                {hasData
                  ? 'Arahkan kursor atau pilih titik grafik untuk melihat rincian volume akta.'
                  : 'Grafik akan menampilkan tren setelah terdapat pencatatan akta.'}
              </span>
            </div>
          )}
        </div>

        {/* Legend */}
        <div className="flex items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
            <span>Volume Pembuatan</span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-amber-500 border-t border-dashed border-amber-500" />
            <span>Garis Rata-rata</span>
          </div>
        </div>
      </div>
    </div>
  );
};
