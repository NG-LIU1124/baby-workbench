const { formatDateTime, formatDate, formatTime } = require('./date');

function getDpr() {
  try {
    if (typeof wx !== 'undefined') {
      if (wx.getWindowInfo) {
        return wx.getWindowInfo().pixelRatio || 2;
      }
      if (wx.getSystemInfoSync) {
        return wx.getSystemInfoSync().pixelRatio || 2;
      }
    }
  } catch (e) {
    // ignore
  }
  return 2;
}

function setupCanvas(canvas, width, height) {
  const dpr = getDpr();
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, height);
  return ctx;
}

function drawDashedLine(ctx, x1, y1, x2, y2, color, dash) {
  ctx.save();
  ctx.beginPath();
  ctx.setLineDash(dash || [4, 4]);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

/**
 * 绘制最近体温趋势折线图
 */
function drawTempChart(canvas, width, height, records, options) {
  const opts = options || {};
  const elder = Boolean(opts.elderMode);
  const ctx = setupCanvas(canvas, width, height);
  const points = (records || [])
    .filter((r) => r.payload && Number(r.payload.temperature) > 0)
    .slice()
    .sort((a, b) => a.recordTime - b.recordTime)
    .slice(-10);

  if (points.length === 0) {
    ctx.fillStyle = '#8C857B';
    ctx.font = elder ? '15px sans-serif' : '13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('暂无体温曲线数据，记录体温后自动生成', width / 2, height / 2);
    return;
  }

  const pad = { top: elder ? 28 : 24, right: 22, bottom: elder ? 38 : 34, left: elder ? 46 : 40 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const temps = points.map((p) => Number(p.payload.temperature));
  const minY = Math.min(35.8, Math.floor((Math.min(...temps) - 0.3) * 10) / 10);
  const maxY = Math.max(39.5, Math.ceil((Math.max(...temps) + 0.3) * 10) / 10);

  const yOf = (t) => pad.top + ((maxY - t) / (maxY - minY || 1)) * plotH;
  const xOf = (i) =>
    points.length === 1
      ? pad.left + plotW / 2
      : pad.left + (i / (points.length - 1)) * plotW;

  const axisFont = elder ? '12px sans-serif' : '10px sans-serif';
  const valFont = elder ? 'bold 12px sans-serif' : '10px sans-serif';
  const medFont = elder ? 'bold 11px sans-serif' : '9px sans-serif';
  const timeFont = elder ? '11px sans-serif' : '9px sans-serif';

  // 背景网格与阈值线
  [36.5, 37.3, 38.5].forEach((ref) => {
    if (ref >= minY && ref <= maxY) {
      const y = yOf(ref);
      const color = ref === 38.5 ? '#E55B5B' : ref === 37.3 ? '#E6922E' : '#EAE3D8';
      drawDashedLine(ctx, pad.left, y, width - pad.right, y, color, ref === 36.5 ? [2, 3] : [5, 4]);
      ctx.fillStyle = ref === 36.5 ? (elder ? '#5C5248' : '#9E968B') : color;
      ctx.font = axisFont;
      ctx.textAlign = 'right';
      ctx.fillText(ref.toFixed(1), pad.left - 5, y + 4);
    }
  });

  // 折线
  ctx.beginPath();
  ctx.strokeStyle = '#F28C5A';
  ctx.lineWidth = elder ? 3 : 2.5;
  ctx.lineJoin = 'round';
  points.forEach((p, idx) => {
    const x = xOf(idx);
    const y = yOf(Number(p.payload.temperature));
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  const daySet = new Set(points.map((p) => formatDate(p.recordTime)));
  const multiDay = daySet.size > 1;
  const todayStr = formatDate(Date.now());

  // 数据点与标签
  points.forEach((p, idx) => {
    const temp = Number(p.payload.temperature);
    const x = xOf(idx);
    const y = yOf(temp);
    const dotColor = temp >= 38.5 ? '#E55B5B' : temp >= 37.3 ? '#E6922E' : '#5DBB8A';

    ctx.beginPath();
    ctx.fillStyle = '#FFFFFF';
    ctx.arc(x, y, elder ? 6 : 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.fillStyle = dotColor;
    ctx.arc(x, y, elder ? 4.2 : 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = elder ? '#1E1914' : '#3E362E';
    ctx.font = valFont;
    ctx.textAlign = 'center';
    ctx.fillText(temp.toFixed(1), x, y - (elder ? 10 : 9));

    if (p.payload.medicine) {
      ctx.fillStyle = '#3E78B2';
      ctx.font = medFont;
      ctx.fillText('药', x, y + (elder ? 16 : 14));
    }

    const showLabel =
      idx === 0 ||
      idx === points.length - 1 ||
      points.length <= 4 ||
      (elder ? idx % 3 === 0 : idx % 2 === 0);
    if (showLabel) {
      const dStr = formatDate(p.recordTime);
      const tStr = formatTime(p.recordTime);
      const label = multiDay && dStr !== todayStr ? `${dStr.slice(5)} ${tStr}` : tStr;
      ctx.fillStyle = elder ? '#4A4036' : '#8C857B';
      ctx.font = timeFont;
      ctx.textAlign = 'center';
      ctx.fillText(label, x, height - 10);
    }
  });
}

/**
 * 绘制 WHO 生长曲线对比图（含 P3~P97 标准参考区间 + 宝宝实测折线）
 */
function drawGrowthChart(canvas, width, height, points, whoSeries, metricLabel, unit, options) {
  const opts = options || {};
  const elder = Boolean(opts.elderMode);
  const ctx = setupCanvas(canvas, width, height);
  if (!whoSeries || whoSeries.length < 2) return;

  const pad = { top: elder ? 28 : 26, right: 20, bottom: elder ? 36 : 32, left: elder ? 48 : 42 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const minM = whoSeries[0].month;
  const maxPointM = (points || []).reduce((mx, pt) => (pt && pt.month > mx ? pt.month : mx), 0);
  const maxM = Math.max(whoSeries[whoSeries.length - 1].month, Math.min(72, Math.ceil(maxPointM / 3) * 3));

  let minVal = whoSeries[0].p3;
  let maxVal = whoSeries[whoSeries.length - 1].p97;
  (points || []).forEach((pt) => {
    if (pt.value < minVal) minVal = pt.value;
    if (pt.value > maxVal) maxVal = pt.value;
  });
  const yMargin = metricLabel === '身高' ? 2 : 1;
  minVal = Math.floor(minVal - yMargin);
  maxVal = Math.ceil(maxVal + yMargin);

  const xOf = (m) => pad.left + ((m - minM) / (maxM - minM || 1)) * plotW;
  const yOf = (v) => pad.top + ((maxVal - v) / (maxVal - minVal || 1)) * plotH;

  // Y轴参考刻度
  for (let i = 0; i <= 3; i++) {
    const val = minVal + ((maxVal - minVal) * i) / 3;
    const y = yOf(val);
    drawDashedLine(ctx, pad.left, y, width - pad.right, y, '#EFE9E0', [2, 3]);
    ctx.fillStyle = elder ? '#4A4036' : '#9E968B';
    ctx.font = elder ? '12px sans-serif' : '10px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(val.toFixed(0), pad.left - 6, y + 4);
  }

  // P3 - P97 柔和色带
  ctx.beginPath();
  whoSeries.forEach((row, idx) => {
    const x = xOf(row.month);
    const y = yOf(row.p97);
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  for (let i = whoSeries.length - 1; i >= 0; i--) {
    const row = whoSeries[i];
    ctx.lineTo(xOf(row.month), yOf(row.p3));
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(93, 187, 138, 0.14)';
  ctx.fill();

  // P50 中位线
  ctx.beginPath();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = '#5DBB8A';
  ctx.lineWidth = elder ? 2 : 1.5;
  whoSeries.forEach((row, idx) => {
    const x = xOf(row.month);
    const y = yOf(row.p50);
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
  ctx.setLineDash([]);

  // X轴月龄标签（兼容超过 60 月龄的 5~6 岁趋势点）
  const drawnMonths = new Set();
  whoSeries.forEach((row, idx) => {
    const step = whoSeries.length > 8 ? 3 : 2;
    if (idx % step === 0 || idx === whoSeries.length - 1) {
      drawnMonths.add(row.month);
      ctx.fillStyle = elder ? '#4A4036' : '#8C857B';
      ctx.font = elder ? '11px sans-serif' : '9px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${row.month}月`, xOf(row.month), height - 10);
    }
  });
  if (maxM > whoSeries[whoSeries.length - 1].month && !drawnMonths.has(maxM)) {
    ctx.fillStyle = elder ? '#4A4036' : '#8C857B';
    ctx.font = elder ? '11px sans-serif' : '9px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${maxM}月`, xOf(maxM), height - 10);
  }

  // 宝宝实测曲线
  const validPoints = (points || [])
    .filter((pt) => pt.month >= minM && pt.month <= maxM && pt.value > 0)
    .sort((a, b) => a.month - b.month);

  if (validPoints.length > 0) {
    ctx.beginPath();
    ctx.strokeStyle = '#F28C5A';
    ctx.lineWidth = elder ? 3 : 2.5;
    validPoints.forEach((pt, idx) => {
      const x = xOf(pt.month);
      const y = yOf(pt.value);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    validPoints.forEach((pt) => {
      const x = xOf(pt.month);
      const y = yOf(pt.value);
      ctx.beginPath();
      ctx.fillStyle = '#FFFFFF';
      ctx.arc(x, y, elder ? 5.5 : 4.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.fillStyle = '#F28C5A';
      ctx.arc(x, y, elder ? 3.8 : 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = elder ? '#1E1914' : '#3E362E';
      ctx.font = elder ? 'bold 12px sans-serif' : '10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${pt.value}${unit}`, x, y - 9);
    });
  }

  // 右上角图例
  ctx.fillStyle = '#399A68';
  ctx.font = elder ? '11px sans-serif' : '10px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('绿区 WHO P3~P97  虚线 P50', width - pad.right, 15);
}

/**
 * 绘制近7天 24小时作息节律图（横轴 0~24点，纵轴近7天：夜觉/小睡色块 + 奶量/辅食时间点）
 */
function drawRoutineChart(canvas, width, height, records, options) {
  const opts = options || {};
  const elder = Boolean(opts.elderMode);
  const now = opts.nowTs || Date.now();
  const endRefTs = opts.endTs || now;
  const ctx = setupCanvas(canvas, width, height);

  const nowDate = new Date(now);
  const realTodayStart = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate()).getTime();
  const endDateObj = new Date(endRefTs);
  const endDayStart = new Date(endDateObj.getFullYear(), endDateObj.getMonth(), endDateObj.getDate()).getTime();
  const isCurrentWindow = endDayStart === realTodayStart;
  const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const startTs = endDayStart - i * 86400000;
    const endTs = startTs + 86400000;
    const d = new Date(startTs);
    const isToday = startTs === realTodayStart;
    days.push({
      startTs,
      endTs,
      isToday,
      label: isToday
        ? '今天'
        : isCurrentWindow
          ? `周${weekdays[d.getDay()]}`
          : `${d.getMonth() + 1}/${d.getDate()}`
    });
  }

  const windowStart = days[0].startTs - 86400000; // 多取1天用于衔接跨午夜夜觉
  const windowEnd = days[6].endTs;
  const relevant = (records || []).filter((r) => {
    if (!r || !['sleep', 'milk', 'diet'].includes(r.type)) return false;
    const p = r.payload || {};
    const st = Number(p.startTime || r.recordTime) || 0;
    const et = r.type === 'sleep' ? Number(p.endTime) || st + (Number(p.durationMin) || 0) * 60000 : st;
    return et >= windowStart && st <= windowEnd;
  });

  if (relevant.length === 0) {
    ctx.fillStyle = '#8C857B';
    ctx.font = elder ? '14px sans-serif' : '12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('本周期暂无作息数据，记录睡眠或喂养后自动生成', width / 2, height / 2);
    return;
  }

  const pad = {
    top: elder ? 26 : 24,
    right: 12,
    bottom: elder ? 24 : 22,
    left: elder ? 44 : 38
  };
  const plotW = Math.max(80, width - pad.left - pad.right);
  const plotH = Math.max(80, height - pad.top - pad.bottom);
  const rowH = plotH / 7;
  const plotLeft = pad.left;
  const plotRight = pad.left + plotW;
  const xOfHour = (h) => plotLeft + (Math.max(0, Math.min(24, h)) / 24) * plotW;

  // 顶部图例
  const legendFont = elder ? '11px sans-serif' : '10px sans-serif';
  const legendY = elder ? 14 : 13;
  ctx.font = legendFont;
  ctx.textAlign = 'left';
  let lx = plotLeft;
  const legendItems = [
    { type: 'rect', color: '#7D6AD8', label: '夜觉' },
    { type: 'rect', color: '#B8AAF2', label: '小睡' },
    { type: 'dot', color: '#F28C5A', label: '奶量' },
    { type: 'dot', color: '#45A972', label: '辅食' }
  ];
  legendItems.forEach((it) => {
    ctx.fillStyle = it.color;
    if (it.type === 'rect') {
      ctx.fillRect(lx, legendY - 7, 10, 7);
    } else {
      ctx.beginPath();
      ctx.arc(lx + 4, legendY - 3.5, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = elder ? '#4A4036' : '#7A7267';
    ctx.fillText(it.label, lx + 13, legendY);
    lx += elder ? 46 : 42;
  });

  // 夜间柔和背景带 (0~6点, 20~24点)
  ctx.fillStyle = 'rgba(125, 106, 216, 0.06)';
  ctx.fillRect(xOfHour(0), pad.top, xOfHour(6) - xOfHour(0), plotH);
  ctx.fillRect(xOfHour(20), pad.top, xOfHour(24) - xOfHour(20), plotH);

  // 垂直时间参考线与 X 轴刻度
  [0, 6, 12, 18, 24].forEach((hr) => {
    const x = xOfHour(hr);
    drawDashedLine(ctx, x, pad.top, x, pad.top + plotH, '#EAE2D6', [2, 3]);
    ctx.fillStyle = elder ? '#4A4036' : '#8C857B';
    ctx.font = elder ? '11px sans-serif' : '9px sans-serif';
    ctx.textAlign = hr === 0 ? 'left' : hr === 24 ? 'right' : 'center';
    ctx.fillText(`${hr}点`, x, height - 6);
  });

  // 辅助圆角矩形
  const fillRoundRect = (x, y, w, h, r, color) => {
    const rw = Math.max(2, w);
    const radius = Math.min(r, rw / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + rw - radius, y);
    ctx.quadraticCurveTo(x + rw, y, x + rw, y + radius);
    ctx.lineTo(x + rw, y + h - radius);
    ctx.quadraticCurveTo(x + rw, y + h, x + rw - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };

  // 每日轨道与数据绘制
  days.forEach((day, idx) => {
    const rowTop = pad.top + idx * rowH;
    const cy = rowTop + rowH / 2;
    const barH = Math.max(10, Math.min(16, rowH - 8));
    const barY = cy - barH / 2;

    // 当天轨道底色
    fillRoundRect(plotLeft, barY, plotW, barH, 4, day.isToday ? 'rgba(242, 140, 90, 0.09)' : 'rgba(0, 0, 0, 0.03)');

    // 左侧日期/星期标签
    ctx.fillStyle = day.isToday ? '#E06E38' : elder ? '#3E362E' : '#7A7267';
    ctx.font = day.isToday
      ? elder
        ? 'bold 11px sans-serif'
        : 'bold 10px sans-serif'
      : elder
        ? '11px sans-serif'
        : '10px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(day.label, plotLeft - 5, cy + 4);

    // 1) 绘制睡眠色块（支持跨午夜分段，并严格钳制在 0~24点 轨道内不溢出）
    relevant.forEach((r) => {
      if (r.type !== 'sleep') return;
      const p = r.payload || {};
      const st = Number(p.startTime || r.recordTime) || 0;
      const durMs = Math.max(60000, (Number(p.durationMin) || 0) * 60000);
      const et = Number(p.endTime) || st + durMs;
      if (et <= day.startTs || st >= day.endTs) return;
      const segStart = Math.max(st, day.startTs);
      const segEnd = Math.min(et, day.endTs);
      const h1 = (segStart - day.startTs) / 3600000;
      const h2 = (segEnd - day.startTs) / 3600000;
      const rawX1 = xOfHour(h1);
      const rawX2 = xOfHour(h2);
      const segW = Math.min(plotW, Math.max(3, rawX2 - rawX1));
      const clampedX = Math.max(plotLeft, Math.min(rawX1, plotRight - segW));
      const clampedW = Math.min(segW, plotRight - clampedX);
      const isNight = p.sleepType === '夜觉' || (Number(p.durationMin) || 0) >= 360;
      fillRoundRect(clampedX, barY + 1, clampedW, barH - 2, 3, isNight ? '#7D6AD8' : '#B8AAF2');
    });

    // 2) 绘制奶量（橙色圆点）与辅食（绿色圆点），严格钳制在轨道边界内
    relevant.forEach((r) => {
      if (r.type !== 'milk' && r.type !== 'diet') return;
      const ts = Number(r.recordTime) || 0;
      if (ts < day.startTs || ts >= day.endTs) return;
      const hr = (ts - day.startTs) / 3600000;
      const dotR = elder ? 3.5 : 3;
      const rawX = xOfHour(hr);
      const x = Math.max(plotLeft + dotR + 1, Math.min(plotRight - dotR - 1, rawX));
      const dotY = r.type === 'milk' ? cy - 2.5 : cy + 3;

      ctx.beginPath();
      ctx.fillStyle = '#FFFFFF';
      ctx.arc(x, dotY, dotR + 1, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.fillStyle = r.type === 'milk' ? '#F28C5A' : '#45A972';
      ctx.arc(x, dotY, dotR, 0, Math.PI * 2);
      ctx.fill();
    });
  });
}

module.exports = {
  drawTempChart,
  drawGrowthChart,
  drawRoutineChart
};
