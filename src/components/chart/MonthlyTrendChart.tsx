import React, { useMemo, useState } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import * as echarts from 'echarts';

export interface MonthlyTrajectoryItem {
  month: string; // 'YYYY-MM'
  label: string;
  active: number;
  batal: number;
  total: number;
  lastRep: number;
}

type RangePreset = '3M' | '6M' | 'YTD' | '1Y' | 'ALL';

interface MonthlyTrendChartProps {
  data: MonthlyTrajectoryItem[];
  baselineRepertorium: number;
}

export const MonthlyTrendChart: React.FC<MonthlyTrendChartProps> = ({
  data,
  baselineRepertorium,
}) => {
  const [rangePreset, setRangePreset] = useState<RangePreset>('ALL');
  const [hiddenSeries, setHiddenSeries] = useState<Record<string, boolean>>({});

  const visibleData = useMemo(() => {
    if (data.length === 0 || rangePreset === 'ALL') return data;

    if (rangePreset === '3M') return data.slice(-3);
    if (rangePreset === '6M') return data.slice(-6);
    if (rangePreset === '1Y') return data.slice(-12);

    if (rangePreset === 'YTD') {
      const latestYear = data[data.length - 1].month.substring(0, 4);
      const ytdItems = data.filter((d) => d.month.startsWith(latestYear));
      return ytdItems.length > 0 ? ytdItems : data;
    }

    return data;
  }, [data, rangePreset]);

  // Instance khusus Legend bawaan ECharts (-o-) agar tetap diam saat chart di-scroll
  const legendOption: EChartsOption = useMemo(
    () => ({
      animation: false,
      legend: {
        show: true,
        top: 'middle',
        left: 'center',
        itemWidth: 12,
        itemHeight: 10,
        itemGap: 16,
        selected: {
          'Akta Baru': !hiddenSeries['Akta Baru'],
          'Akta Batal': !hiddenSeries['Akta Batal'],
          'Tren Kumulatif': !hiddenSeries['Tren Kumulatif'],
        },
        textStyle: {
          color: '#64748b',
          fontSize: 11,
          fontWeight: 500,
          fontFamily: 'inherit',
        },
      },
      xAxis: { show: false, data: [] },
      yAxis: { show: false },
      series: [
        {
          name: 'Akta Baru',
          type: 'bar',
          data: [],
          itemStyle: { color: '#0ea5e9' },
        },
        {
          name: 'Akta Batal',
          type: 'bar',
          data: [],
          itemStyle: { color: '#fb7185' },
        },
        {
          name: 'Tren Kumulatif',
          type: 'line',
          symbol: 'circle',
          symbolSize: 8,
          data: [],
          lineStyle: { color: '#10b981', width: 2.5 },
          itemStyle: { color: '#10b981', borderColor: '#ffffff', borderWidth: 2 },
        },
      ],
    }),
    [hiddenSeries]
  );

  // Instance Chart Utama (tanpa legend internal karena sudah di atas)
  const option: EChartsOption = useMemo(() => {
    const labels = visibleData.map((d) => d.label);
    const activeData = visibleData.map((d) => d.active);
    const batalData = visibleData.map((d) => d.batal);
    const cumulativeData = visibleData.map((d) => d.lastRep);

    const maxMonthlyVolume = Math.max(...visibleData.map((m) => m.total), 10);
    const firstRepInView = visibleData[0]?.lastRep ?? baselineRepertorium;
    const minRep = Math.max(0, Math.min(baselineRepertorium, firstRepInView) - 50);
    const maxRep = Math.max(...visibleData.map((m) => m.lastRep), minRep + 200);

    const isBatalHidden = !!hiddenSeries['Akta Batal'];
    const isActiveHidden = !!hiddenSeries['Akta Baru'];

    return {
      animation: true,
      animationDuration: 650,
      animationEasing: 'cubicOut',
      legend: {
        show: false,
        selected: {
          'Akta Baru': !hiddenSeries['Akta Baru'],
          'Akta Batal': !hiddenSeries['Akta Batal'],
          'Tren Kumulatif': !hiddenSeries['Tren Kumulatif'],
        },
      },
      tooltip: {
        trigger: 'axis',
        axisPointer: {
          type: 'shadow',
          shadowStyle: {
            color: 'rgba(148, 163, 184, 0.08)',
          },
        },
        confine: true,
        backgroundColor: '#0f172a',
        borderColor: '#1e293b',
        borderWidth: 1,
        padding: [8, 12],
        textStyle: {
          color: '#f8fafc',
          fontSize: 11,
          fontFamily: 'inherit',
        },
        formatter: (params: any) => {
          if (!Array.isArray(params) || params.length === 0) return '';
          const idx = params[0].dataIndex;
          const item = visibleData[idx];
          if (!item) return '';

          return `
            <div style="font-size:12px;font-weight:700;margin-bottom:6px;color:#f8fafc;">
              ${item.label} <span style="font-weight:400;color:#94a3b8;">(${item.total} total)</span>
            </div>
            <div style="display:flex;flex-direction:column;gap:3px;font-size:11px;font-family:monospace;">
              <div style="display:flex;justify-content:space-between;gap:14px;">
                <span style="color:#38bdf8;">● Akta Baru:</span>
                <strong>${item.active}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;gap:14px;">
                <span style="color:#fb7185;">● Akta Batal:</span>
                <strong>${item.batal}</strong>
              </div>
              <div style="border-top:1px solid #1e293b;margin-top:3px;padding-top:3px;display:flex;justify-content:space-between;gap:14px;">
                <span style="color:#34d399;">● No. Repertorium:</span>
                <strong>#${item.lastRep}</strong>
              </div>
            </div>
          `;
        },
      },
      grid: {
        top: 28,
        right: 16,
        bottom: 26,
        left: 38,
        containLabel: false,
      },
      xAxis: {
        type: 'category',
        data: labels,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          color: '#64748b',
          fontSize: 11,
          fontWeight: 600,
          margin: 10,
        },
      },
      yAxis: [
        {
          type: 'value',
          min: 0,
          max: maxMonthlyVolume,
          interval: Math.max(1, Math.round(maxMonthlyVolume / 2)),
          splitLine: {
            lineStyle: {
              type: 'dashed',
              color: 'rgba(148, 163, 184, 0.2)',
            },
          },
          axisLabel: {
            color: '#94a3b8',
            fontSize: 10,
            fontFamily: 'monospace',
          },
        },
        {
          type: 'value',
          min: minRep,
          max: maxRep,
          show: false,
        },
      ],
      series: [
        {
          name: 'Akta Batal',
          type: 'bar',
          stack: 'volume',
          yAxisIndex: 0,
          barWidth: '45%',
          barMaxWidth: 80,
          data: batalData,
          itemStyle: {
            color: '#fb7185',
            // Jika Akta Baru dimatikan (atau nilai active = 0), sudut atas ikut membulat
            borderRadius: isActiveHidden ? [4, 4, 4, 4] : [0, 0, 4, 4],
          },
          label: {
            show: isActiveHidden, // Muncul menggantikan label Akta Baru hanya saat Akta Baru dimatikan
            position: 'top',
            distance: 4,
            fontSize: 10,
            fontWeight: 700,
            fontFamily: 'monospace',
            color: '#64748b',
            formatter: (params: any) => `${visibleData[params.dataIndex]?.batal ?? ''}`,
          },
        },
        {
          name: 'Akta Baru',
          type: 'bar',
          stack: 'volume',
          yAxisIndex: 0,
          barWidth: '45%',
          barMaxWidth: 80,
          data: activeData,
          itemStyle: {
            color: '#0ea5e9',
            // Jika Akta Batal dimatikan (atau nilai batal = 0), sudut bawah ikut membulat
            borderRadius: isBatalHidden ? [4, 4, 4, 4] : [4, 4, 0, 0],
          },
          label: {
            show: true,
            position: 'top',
            distance: 4,
            fontSize: 10,
            fontWeight: 700,
            fontFamily: 'monospace',
            color: '#64748b',
            formatter: (params: any) => {
              const item = visibleData[params.dataIndex];
              if (!item) return '';
              // Jika Akta Batal dimatikan tampilkan active saja, jika aktif tampilkan total
              return `${isBatalHidden ? item.active : item.total}`;
            },
          },
        },
        {
          name: 'Tren Kumulatif',
          type: 'line',
          yAxisIndex: 1,
          z: 10,
          smooth: false,
          symbol: 'circle',
          symbolSize: 8,
          data: cumulativeData,
          lineStyle: {
            color: '#10b981',
            width: 2.5,
          },
          itemStyle: {
            color: '#10b981',
            borderColor: '#ffffff',
            borderWidth: 2,
          },
          label: {
            show: true,
            position: 'top',
            distance: 6,
            fontSize: 10,
            fontWeight: 700,
            fontFamily: 'monospace',
            color: '#065f46',
            backgroundColor: 'rgba(255, 255, 255, 0.94)',
            borderColor: '#10b981',
            borderWidth: 0.5,
            borderRadius: 4,
            padding: [2, 5],
            shadowColor: 'rgba(15, 23, 42, 0.12)',
            shadowBlur: 4,
            shadowOffsetY: 1,
            formatter: (params: any) => `#${params.value}`,
          },
          labelLayout: {
            hideOverlap: true,
          },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: 'rgba(16, 185, 129, 0.25)' },
              { offset: 1, color: 'rgba(16, 185, 129, 0.0)' },
            ]),
          },
        },
      ],
    };
  }, [visibleData, baselineRepertorium, hiddenSeries]);

  const needsMobileScroll = visibleData.length >= 6;

  const PRESET_BUTTONS: { key: RangePreset; label: string; minMonths?: number }[] = [
    { key: '3M', label: '3B' },
    { key: '6M', label: '6B', minMonths: 4 },
    { key: 'YTD', label: 'YTD', minMonths: 4 },
    { key: '1Y', label: '1T', minMonths: 7 },
    { key: 'ALL', label: 'Semua' },
  ];

  return (
    <div className="space-y-4">
      {/* Bar Tombol Preset Rentang Waktu (Center di mobile, sejajar di desktop) */}
      {data.length > 3 && (
        <div className="flex flex-col items-center text-center sm:flex-row sm:justify-between sm:text-left gap-2">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Menampilkan <strong className="font-mono text-slate-700 dark:text-slate-200">{visibleData.length}</strong> dari {data.length} bulan
          </span>

          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/60">
            {PRESET_BUTTONS.filter((btn) => !btn.minMonths || data.length >= btn.minMonths).map((btn) => {
              const isActive = rangePreset === btn.key;
              return (
                <button
                  key={btn.key}
                  type="button"
                  onClick={() => setRangePreset(btn.key)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${isActive
                      ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                >
                  {btn.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Legend Bawaan ECharts (-o-) Diam di Luar Kontainer Scroll */}
      <div className="w-full h-8">
        <ReactECharts
          option={legendOption}
          style={{ height: '100%', width: '100%' }}
          opts={{ renderer: 'svg' }}
          onEvents={{
            legendselectchanged: (params: any) => {
              const selectedMap: Record<string, boolean> = params?.selected ?? {};
              setHiddenSeries({
                'Akta Baru': !selectedMap['Akta Baru'],
                'Akta Batal': !selectedMap['Akta Batal'],
                'Tren Kumulatif': !selectedMap['Tren Kumulatif'],
              });
            },
          }}
        />
      </div>

      {/* Chart Container dengan Scroll Horizontal di Mobile saat >= 6 bulan */}
      <div className="w-full overflow-x-auto pb-1">
        <div
          className={`h-64 sm:h-72 ${needsMobileScroll ? 'sm:min-w-full' : 'w-full'}`}
          style={needsMobileScroll ? { minWidth: `${visibleData.length * 88}px` } : undefined}
        >
          <ReactECharts
            option={option}
            notMerge={true}
            style={{ height: '100%', width: '100%' }}
            opts={{ renderer: 'svg' }}
          />
        </div>
      </div>
    </div>
  );
};