import React, { useMemo } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import { DashboardGroup } from '../../types/deedCat';

export interface DonutCategoryItem {
  code: DashboardGroup | 'OTHER';
  name: string;
  count: number;
  percentage: number;
  color: {
    hex: string;
  };
}

interface ClassificationDonutChartProps {
  categories: DonutCategoryItem[];
  totalCount: number;
  hoveredCategory: string | null;
  onHoverCategory: (categoryName: string | null) => void;
  onSelectGroup: (code: DashboardGroup | 'OTHER') => void;
}

export const ClassificationDonutChart: React.FC<ClassificationDonutChartProps> = ({
  categories,
  totalCount,
  hoveredCategory,
  onHoverCategory,
  onSelectGroup,
}) => {
  const option: EChartsOption = useMemo(() => {
    const activeCategories = categories.filter((c) => c.count > 0);
    const hoveredItem = activeCategories.find((c) => c.name === hoveredCategory);

    return {
      animation: true,
      animationDuration: 650,
      animationEasing: 'cubicOut',
      tooltip: {
        trigger: 'item',
        confine: true, // Menjaga tooltip tetap di dalam area chart (tidak terpotong/melebar keluar)
        backgroundColor: '#0f172a',
        borderColor: '#1e293b',
        borderWidth: 1,
        padding: [6, 10],
        textStyle: {
          color: '#f8fafc',
          fontSize: 11,
          fontFamily: 'inherit',
        },
        formatter: (params: any) => {
          const val = params.value ?? 0;
          const pct = Number(params.percent ?? 0).toFixed(1);
          return `
            <div style="font-size:11px;font-weight:600;line-height:1.35;margin-bottom:2px;max-width:200px;white-space:normal;">
              ${params.name}
            </div>
            <div style="font-size:11px;font-family:monospace;color:#cbd5e1;">
              ${val} Akta <span style="color:#38bdf8;">(${pct}%)</span>
            </div>
          `;
        },
      },
      title: {
        text: hoveredItem ? `${hoveredItem.count}` : `${totalCount}`,
        subtext: hoveredItem ? `${hoveredItem.percentage.toFixed(1)}%` : 'Total Akta',
        left: 'center',
        top: '39%',
        itemGap: 16,
        textStyle: {
          fontFamily: 'inherit',
          fontSize: 28,
          fontWeight: 400,
          color: '#64748b',
        },
        subtextStyle: {
          fontSize: 14,
          fontWeight: 400,
          lineHeight: 14,
          fontFamily: 'inherit',
          color: '#94a3b8',
        },
      },
      series: [
        {
          name: 'Proporsi Klasifikasi',
          type: 'pie',
          radius: ['62%', '84%'],
          center: ['50%', '50%'],
          avoidLabelOverlap: false,
          padAngle: 2,
          itemStyle: {
            borderRadius: 6,
          },
          label: {
            show: false,
          },
          emphasis: {
            scale: true,
            scaleSize: 6,
            itemStyle: {
              shadowBlur: 12,
              shadowColor: 'rgba(0, 0, 0, 0.18)',
            },
          },
          labelLine: {
            show: false,
          },
          data:
            activeCategories.length > 0
              ? activeCategories.map((cat) => ({
                value: cat.count,
                name: cat.name,
                code: cat.code,
                itemStyle: {
                  color: cat.color.hex,
                  opacity:
                    hoveredCategory && hoveredCategory !== cat.name ? 0.35 : 1,
                },
              }))
              : [
                {
                  value: 0,
                  name: 'Belum ada data',
                  itemStyle: { color: '#cbd5e1' },
                },
              ],
        },
      ],
    };
  }, [categories, hoveredCategory, totalCount]);

  const onEvents = useMemo(
    () => ({
      click: (params: any) => {
        if (params?.data?.code) {
          onSelectGroup(params.data.code);
        }
      },
      mouseover: (params: any) => {
        if (params?.name && params.name !== 'Belum ada data') {
          onHoverCategory(params.name);
        }
      },
      mouseout: () => {
        onHoverCategory(null);
      },
    }),
    [onHoverCategory, onSelectGroup]
  );

  return (
    <div className="w-full flex items-center justify-center py-1">
      <ReactECharts
        option={option}
        onEvents={onEvents}
        style={{ height: '230px', width: '100%' }}
        opts={{ renderer: 'svg' }}
      />
    </div>
  );
};