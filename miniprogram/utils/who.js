/**
 * WHO（世界卫生组织）0~5岁（0~60个月）儿童生长发育标准参考表
 * 身高单位：cm，体重单位：kg，头围单位：cm，包含 P3 / P50 / P97 三个关键百分位
 */
const WHO_STANDARDS = {
  boy: {
    height: [
      { month: 0, p3: 46.3, p50: 49.9, p97: 53.4 },
      { month: 1, p3: 51.1, p50: 54.7, p97: 58.4 },
      { month: 2, p3: 54.7, p50: 58.4, p97: 62.2 },
      { month: 3, p3: 57.6, p50: 61.4, p97: 65.3 },
      { month: 4, p3: 60.0, p50: 63.9, p97: 67.8 },
      { month: 5, p3: 61.9, p50: 65.9, p97: 69.9 },
      { month: 6, p3: 63.6, p50: 67.6, p97: 71.6 },
      { month: 9, p3: 67.7, p50: 72.0, p97: 76.2 },
      { month: 12, p3: 71.3, p50: 75.7, p97: 80.2 },
      { month: 15, p3: 74.4, p50: 79.1, p97: 83.9 },
      { month: 18, p3: 77.2, p50: 82.3, p97: 87.3 },
      { month: 21, p3: 79.7, p50: 85.1, p97: 90.5 },
      { month: 24, p3: 81.4, p50: 87.1, p97: 92.9 },
      { month: 27, p3: 83.6, p50: 89.6, p97: 95.7 },
      { month: 30, p3: 85.5, p50: 91.9, p97: 98.3 },
      { month: 33, p3: 87.3, p50: 94.1, p97: 100.8 },
      { month: 36, p3: 89.0, p50: 96.1, p97: 103.1 },
      { month: 39, p3: 90.6, p50: 98.0, p97: 105.4 },
      { month: 42, p3: 92.2, p50: 99.9, p97: 107.5 },
      { month: 45, p3: 93.7, p50: 101.6, p97: 109.6 },
      { month: 48, p3: 95.3, p50: 103.3, p97: 111.4 },
      { month: 51, p3: 96.8, p50: 105.0, p97: 113.3 },
      { month: 54, p3: 98.3, p50: 106.7, p97: 115.1 },
      { month: 57, p3: 99.7, p50: 108.3, p97: 116.9 },
      { month: 60, p3: 101.2, p50: 110.0, p97: 118.7 }
    ],
    weight: [
      { month: 0, p3: 2.5, p50: 3.3, p97: 4.3 },
      { month: 1, p3: 3.4, p50: 4.5, p97: 5.7 },
      { month: 2, p3: 4.4, p50: 5.6, p97: 7.0 },
      { month: 3, p3: 5.1, p50: 6.4, p97: 7.9 },
      { month: 4, p3: 5.6, p50: 7.0, p97: 8.6 },
      { month: 5, p3: 6.1, p50: 7.5, p97: 9.2 },
      { month: 6, p3: 6.4, p50: 7.9, p97: 9.7 },
      { month: 9, p3: 7.2, p50: 8.9, p97: 10.9 },
      { month: 12, p3: 7.8, p50: 9.6, p97: 11.8 },
      { month: 15, p3: 8.4, p50: 10.3, p97: 12.7 },
      { month: 18, p3: 8.9, p50: 10.9, p97: 13.5 },
      { month: 21, p3: 9.4, p50: 11.5, p97: 14.3 },
      { month: 24, p3: 9.8, p50: 12.2, p97: 15.1 },
      { month: 27, p3: 10.3, p50: 12.7, p97: 15.9 },
      { month: 30, p3: 10.7, p50: 13.3, p97: 16.6 },
      { month: 33, p3: 11.1, p50: 13.8, p97: 17.4 },
      { month: 36, p3: 11.4, p50: 14.3, p97: 18.1 },
      { month: 39, p3: 11.8, p50: 14.8, p97: 18.8 },
      { month: 42, p3: 12.1, p50: 15.3, p97: 19.5 },
      { month: 45, p3: 12.5, p50: 15.8, p97: 20.2 },
      { month: 48, p3: 12.9, p50: 16.3, p97: 20.9 },
      { month: 51, p3: 13.2, p50: 16.8, p97: 21.7 },
      { month: 54, p3: 13.6, p50: 17.3, p97: 22.4 },
      { month: 57, p3: 13.9, p50: 17.8, p97: 23.2 },
      { month: 60, p3: 14.3, p50: 18.3, p97: 23.9 }
    ],
    head: [
      { month: 0, p3: 32.1, p50: 34.5, p97: 36.9 },
      { month: 1, p3: 35.1, p50: 37.3, p97: 39.5 },
      { month: 2, p3: 36.9, p50: 39.1, p97: 41.3 },
      { month: 3, p3: 38.3, p50: 40.5, p97: 42.7 },
      { month: 4, p3: 39.4, p50: 41.6, p97: 43.9 },
      { month: 5, p3: 40.3, p50: 42.6, p97: 44.8 },
      { month: 6, p3: 41.0, p50: 43.3, p97: 45.6 },
      { month: 9, p3: 42.6, p50: 45.0, p97: 47.4 },
      { month: 12, p3: 43.6, p50: 46.1, p97: 48.5 },
      { month: 15, p3: 44.3, p50: 46.8, p97: 49.3 },
      { month: 18, p3: 44.9, p50: 47.4, p97: 49.9 },
      { month: 21, p3: 45.3, p50: 47.9, p97: 50.4 },
      { month: 24, p3: 45.7, p50: 48.3, p97: 50.8 },
      { month: 27, p3: 46.0, p50: 48.6, p97: 51.2 },
      { month: 30, p3: 46.3, p50: 48.9, p97: 51.5 },
      { month: 33, p3: 46.6, p50: 49.2, p97: 51.8 },
      { month: 36, p3: 46.8, p50: 49.5, p97: 52.1 },
      { month: 39, p3: 47.0, p50: 49.7, p97: 52.4 },
      { month: 42, p3: 47.2, p50: 49.9, p97: 52.6 },
      { month: 45, p3: 47.4, p50: 50.1, p97: 52.8 },
      { month: 48, p3: 47.5, p50: 50.2, p97: 53.0 },
      { month: 51, p3: 47.6, p50: 50.4, p97: 53.1 },
      { month: 54, p3: 47.8, p50: 50.5, p97: 53.3 },
      { month: 57, p3: 47.9, p50: 50.6, p97: 53.4 },
      { month: 60, p3: 48.0, p50: 50.7, p97: 53.5 }
    ]
  },
  girl: {
    height: [
      { month: 0, p3: 45.6, p50: 49.1, p97: 52.7 },
      { month: 1, p3: 50.0, p50: 53.7, p97: 57.4 },
      { month: 2, p3: 53.2, p50: 57.1, p97: 60.9 },
      { month: 3, p3: 55.8, p50: 59.8, p97: 63.8 },
      { month: 4, p3: 58.0, p50: 62.1, p97: 66.2 },
      { month: 5, p3: 59.9, p50: 64.0, p97: 68.2 },
      { month: 6, p3: 61.5, p50: 65.7, p97: 70.0 },
      { month: 9, p3: 65.6, p50: 70.1, p97: 74.7 },
      { month: 12, p3: 69.2, p50: 74.0, p97: 78.9 },
      { month: 15, p3: 72.4, p50: 77.5, p97: 82.6 },
      { month: 18, p3: 75.2, p50: 80.7, p97: 86.2 },
      { month: 21, p3: 77.8, p50: 83.7, p97: 89.5 },
      { month: 24, p3: 79.6, p50: 85.7, p97: 91.9 },
      { month: 27, p3: 81.9, p50: 88.3, p97: 94.7 },
      { month: 30, p3: 84.0, p50: 90.7, p97: 97.4 },
      { month: 33, p3: 85.9, p50: 92.9, p97: 99.9 },
      { month: 36, p3: 87.8, p50: 95.1, p97: 102.3 },
      { month: 39, p3: 89.5, p50: 97.1, p97: 104.6 },
      { month: 42, p3: 91.2, p50: 99.0, p97: 106.8 },
      { month: 45, p3: 92.9, p50: 100.9, p97: 108.9 },
      { month: 48, p3: 94.5, p50: 102.7, p97: 111.0 },
      { month: 51, p3: 96.0, p50: 104.5, p97: 113.0 },
      { month: 54, p3: 97.5, p50: 106.2, p97: 114.9 },
      { month: 57, p3: 99.0, p50: 107.8, p97: 116.8 },
      { month: 60, p3: 100.4, p50: 109.4, p97: 118.6 }
    ],
    weight: [
      { month: 0, p3: 2.4, p50: 3.2, p97: 4.2 },
      { month: 1, p3: 3.2, p50: 4.2, p97: 5.4 },
      { month: 2, p3: 4.0, p50: 5.1, p97: 6.5 },
      { month: 3, p3: 4.6, p50: 5.8, p97: 7.4 },
      { month: 4, p3: 5.1, p50: 6.4, p97: 8.1 },
      { month: 5, p3: 5.5, p50: 6.9, p97: 8.7 },
      { month: 6, p3: 5.8, p50: 7.3, p97: 9.2 },
      { month: 9, p3: 6.6, p50: 8.2, p97: 10.4 },
      { month: 12, p3: 7.1, p50: 8.9, p97: 11.3 },
      { month: 15, p3: 7.7, p50: 9.6, p97: 12.2 },
      { month: 18, p3: 8.2, p50: 10.2, p97: 13.0 },
      { month: 21, p3: 8.7, p50: 10.9, p97: 13.8 },
      { month: 24, p3: 9.2, p50: 11.5, p97: 14.6 },
      { month: 27, p3: 9.6, p50: 12.1, p97: 15.4 },
      { month: 30, p3: 10.1, p50: 12.7, p97: 16.2 },
      { month: 33, p3: 10.5, p50: 13.3, p97: 17.0 },
      { month: 36, p3: 11.0, p50: 13.9, p97: 17.8 },
      { month: 39, p3: 11.4, p50: 14.4, p97: 18.6 },
      { month: 42, p3: 11.8, p50: 15.0, p97: 19.4 },
      { month: 45, p3: 12.1, p50: 15.5, p97: 20.2 },
      { month: 48, p3: 12.5, p50: 16.1, p97: 21.1 },
      { month: 51, p3: 12.9, p50: 16.6, p97: 21.9 },
      { month: 54, p3: 13.2, p50: 17.2, p97: 22.8 },
      { month: 57, p3: 13.6, p50: 17.7, p97: 23.6 },
      { month: 60, p3: 14.0, p50: 18.2, p97: 24.4 }
    ],
    head: [
      { month: 0, p3: 31.7, p50: 33.9, p97: 36.1 },
      { month: 1, p3: 34.3, p50: 36.5, p97: 38.8 },
      { month: 2, p3: 36.0, p50: 38.3, p97: 40.5 },
      { month: 3, p3: 37.2, p50: 39.5, p97: 41.9 },
      { month: 4, p3: 38.2, p50: 40.6, p97: 43.0 },
      { month: 5, p3: 39.1, p50: 41.5, p97: 43.9 },
      { month: 6, p3: 39.8, p50: 42.2, p97: 44.6 },
      { month: 9, p3: 41.3, p50: 43.8, p97: 46.3 },
      { month: 12, p3: 42.3, p50: 44.9, p97: 47.5 },
      { month: 15, p3: 43.1, p50: 45.7, p97: 48.3 },
      { month: 18, p3: 43.6, p50: 46.2, p97: 48.8 },
      { month: 21, p3: 44.1, p50: 46.7, p97: 49.4 },
      { month: 24, p3: 44.6, p50: 47.2, p97: 49.8 },
      { month: 27, p3: 44.9, p50: 47.6, p97: 50.2 },
      { month: 30, p3: 45.3, p50: 47.9, p97: 50.6 },
      { month: 33, p3: 45.6, p50: 48.2, p97: 50.9 },
      { month: 36, p3: 45.8, p50: 48.5, p97: 51.2 },
      { month: 39, p3: 46.1, p50: 48.8, p97: 51.5 },
      { month: 42, p3: 46.3, p50: 49.0, p97: 51.7 },
      { month: 45, p3: 46.5, p50: 49.2, p97: 51.9 },
      { month: 48, p3: 46.6, p50: 49.3, p97: 52.1 },
      { month: 51, p3: 46.8, p50: 49.5, p97: 52.3 },
      { month: 54, p3: 46.9, p50: 49.6, p97: 52.4 },
      { month: 57, p3: 47.1, p50: 49.8, p97: 52.6 },
      { month: 60, p3: 47.2, p50: 49.9, p97: 52.7 }
    ]
  }
};

function resolveMetric(metric) {
  if (metric === 'weight') return 'weight';
  if (metric === 'head') return 'head';
  return 'height';
}

function getWhoSeries(gender, metric, minMonth, maxMonth) {
  const g = gender === 'girl' ? 'girl' : 'boy';
  const m = resolveMetric(metric);
  const list = WHO_STANDARDS[g][m];
  const minM = minMonth != null ? minMonth : 0;
  const maxM = maxMonth != null ? maxMonth : 60;
  const filtered = list.filter((item) => item.month >= minM && item.month <= maxM);
  return filtered.length >= 2 ? filtered : list;
}

function interpolateRow(list, ageMonths) {
  const clamped = Math.max(list[0].month, Math.min(list[list.length - 1].month, ageMonths));
  for (let i = 0; i < list.length - 1; i++) {
    const cur = list[i];
    const next = list[i + 1];
    if (clamped >= cur.month && clamped <= next.month) {
      const ratio = (clamped - cur.month) / (next.month - cur.month || 1);
      return {
        p3: Number((cur.p3 + (next.p3 - cur.p3) * ratio).toFixed(1)),
        p50: Number((cur.p50 + (next.p50 - cur.p50) * ratio).toFixed(1)),
        p97: Number((cur.p97 + (next.p97 - cur.p97) * ratio).toFixed(1))
      };
    }
  }
  const last = list[list.length - 1];
  return { p3: last.p3, p50: last.p50, p97: last.p97 };
}

function evaluateGrowth(gender, metric, ageMonths, value) {
  const g = gender === 'girl' ? 'girl' : 'boy';
  const m = resolveMetric(metric);
  const list = WHO_STANDARDS[g][m];
  const ref = interpolateRow(list, ageMonths);
  const val = Number(value);

  if (isNaN(val) || val <= 0) {
    return { status: '暂无数据', color: '#8C857B', ref, outOfWhoRange: false };
  }
  if (Number(ageMonths) > 60) {
    return {
      status: '超过 WHO 0~5岁标准（仅趋势追踪）',
      color: '#5B9BD5',
      ref,
      outOfWhoRange: true
    };
  }
  if (val < ref.p3) {
    return {
      status: '低于 P3 参考线',
      color: '#E6922E',
      ref,
      outOfWhoRange: false
    };
  }
  if (val > ref.p97) {
    return {
      status: '高于 P97 参考线',
      color: '#5B9BD5',
      ref,
      outOfWhoRange: false
    };
  }
  return {
    status: 'WHO 标准范围内',
    color: '#5DBB8A',
    ref,
    outOfWhoRange: false
  };
}

module.exports = {
  WHO_STANDARDS,
  getWhoSeries,
  evaluateGrowth
};
