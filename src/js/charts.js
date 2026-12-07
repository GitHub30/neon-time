import { escapeHtml, finiteNumber, formatHoursDecimal } from './calc.js';

/** Pure inline SVG stacked bar chart for daily regular / overtime / holiday hours */
export function renderDailyHoursChart(dailyMetrics, labels) {
  const worked = dailyMetrics.filter((d) => d.netWorkMinutes > 0);
  if (worked.length === 0) {
    return `<p class="chart-empty">${escapeHtml(labels.noData)}</p>`;
  }

  const width = 680;
  const height = 220;
  const padL = 36;
  const padR = 14;
  const padT = 16;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxMin = Math.max(600, ...dailyMetrics.map((d) => finiteNumber(d.netWorkMinutes, 0, 0, 2160)));
  const maxHours = Math.ceil(maxMin / 60 / 2) * 2;
  const scaleY = (mins) => (finiteNumber(mins, 0, 0, maxHours * 60) / (maxHours * 60)) * plotH;

  const count = dailyMetrics.length;
  const step = plotW / count;
  const barW = Math.max(4, Math.min(14, step - 4));

  const gridLines = [];
  for (let h = 0; h <= maxHours; h += Math.max(2, Math.ceil(maxHours / 5))) {
    const y = padT + plotH - scaleY(h * 60);
    gridLines.push(
      `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${width - padR}" y2="${y.toFixed(1)}" class="chart-grid"/>`,
      `<text x="${padL - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" class="chart-axis">${h}h</text>`
    );
  }

  const y8 = padT + plotH - scaleY(480);
  const bars = dailyMetrics
    .map((d, i) => {
      const x = padL + i * step + (step - barW) / 2;
      const dayNum = Number(d.dateKey.slice(-2));
      const showLabel = dayNum === 1 || dayNum % 5 === 0 || dayNum === count;
      const labelEl = showLabel
        ? `<text x="${(x + barW / 2).toFixed(1)}" y="${height - 9}" text-anchor="middle" class="chart-axis">${dayNum}</text>`
        : '';

      if (d.netWorkMinutes <= 0) return labelEl;

      const regH = scaleY(d.regularMinutes + d.nonStatutoryHolidayMinutes);
      const otH = scaleY(d.overtimeMinutes);
      const holH = scaleY(d.statutoryHolidayMinutes);
      let cursorY = padT + plotH;
      const rects = [];

      if (holH > 0) {
        cursorY -= holH;
        rects.push(`<rect x="${x.toFixed(1)}" y="${cursorY.toFixed(1)}" width="${barW.toFixed(1)}" height="${holH.toFixed(1)}" rx="2" class="bar-holiday"/>`);
      }
      if (regH > 0) {
        cursorY -= regH;
        rects.push(`<rect x="${x.toFixed(1)}" y="${cursorY.toFixed(1)}" width="${barW.toFixed(1)}" height="${regH.toFixed(1)}" rx="2" class="bar-regular"/>`);
      }
      if (otH > 0) {
        cursorY -= otH;
        rects.push(`<rect x="${x.toFixed(1)}" y="${cursorY.toFixed(1)}" width="${barW.toFixed(1)}" height="${otH.toFixed(1)}" rx="2" class="bar-overtime"/>`);
      }
      return `<g><title>${escapeHtml(d.dateKey)}: ${escapeHtml(formatHoursDecimal(d.netWorkMinutes))}</title>${rects.join('')}</g>${labelEl}`;
    })
    .join('');

  return `
    <svg class="svg-chart" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escapeHtml(labels.title)}">
      ${gridLines.join('')}
      <line x1="${padL}" y1="${y8.toFixed(1)}" x2="${width - padR}" y2="${y8.toFixed(1)}" class="chart-ref-line"/>
      ${bars}
    </svg>
    <div class="chart-legend" aria-hidden="true">
      <span class="legend-item"><span class="legend-swatch sw-regular"></span>${escapeHtml(labels.regular)}</span>
      <span class="legend-item"><span class="legend-swatch sw-overtime"></span>${escapeHtml(labels.overtime)}</span>
      <span class="legend-item"><span class="legend-swatch sw-holiday"></span>${escapeHtml(labels.holiday)}</span>
    </div>
  `;
}

/** 6-month overtime trend bar chart with dynamic gridlines & dedicated right gutter for Art. 36 threshold labels */
export function renderOvertimeTrendChart(series, labels) {
  const width = 580;
  const height = 225;
  const padL = 38;
  const padR = 76; // Dedicated gutter so 35h/45h labels never collide with rightmost bar
  const padT = 22;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const safeSeries = series.map((s) => ({
    ...s,
    minutes: finiteNumber(s.minutes, 0, 0, 24000),
  }));

  const peakH = Math.max(50, ...safeSeries.map((s) => s.minutes / 60));
  const stepH = Math.max(15, Math.ceil(peakH / 4 / 5) * 5);
  const maxH = Math.ceil((peakH + 5) / stepH) * stepH;
  const scaleY = (h) => (h / maxH) * plotH;

  const gridTicks = [];
  for (let h = 0; h <= maxH; h += stepH) gridTicks.push(h);

  const grid = gridTicks
    .map((h) => {
      const y = padT + plotH - scaleY(h);
      return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${width - padR}" y2="${y.toFixed(1)}" class="chart-grid"/>
              <text x="${padL - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" class="chart-axis">${h}h</text>`;
    })
    .join('');

  const y35 = padT + plotH - scaleY(35);
  const y45 = padT + plotH - scaleY(45);

  const step = plotW / Math.max(1, safeSeries.length);
  const barW = Math.min(38, step * 0.54);

  const bars = safeSeries
    .map((s, idx) => {
      const hrs = s.minutes / 60;
      const bh = scaleY(hrs);
      const x = padL + idx * step + (step - barW) / 2;
      const y = padT + plotH - bh;
      const cls = hrs >= 45 ? 'bar-danger' : hrs >= 35 ? 'bar-warn' : 'bar-regular';
      return `<g>
        <title>${escapeHtml(s.key || s.label)}: ${hrs.toFixed(1)}h</title>
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(2, bh).toFixed(1)}" rx="5" class="${cls}"/>
        <text x="${(x + barW / 2).toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle" class="chart-val">${hrs.toFixed(1)}h</text>
        <text x="${(x + barW / 2).toFixed(1)}" y="${height - 9}" text-anchor="middle" class="chart-axis">${escapeHtml(s.label)}</text>
      </g>`;
    })
    .join('');

  return `
    <svg class="svg-chart" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escapeHtml(labels.title)}">
      ${grid}
      <line x1="${padL}" y1="${y35.toFixed(1)}" x2="${width - padR}" y2="${y35.toFixed(1)}" class="chart-limit-warn"/>
      <text x="${width - padR + 5}" y="${(y35 + 3.5).toFixed(1)}" text-anchor="start" class="chart-limit-label-warn">${escapeHtml(labels.limit35)}</text>
      <line x1="${padL}" y1="${y45.toFixed(1)}" x2="${width - padR}" y2="${y45.toFixed(1)}" class="chart-limit-danger"/>
      <text x="${width - padR + 5}" y="${(y45 + 3.5).toFixed(1)}" text-anchor="start" class="chart-limit-label-danger">${escapeHtml(labels.limit45)}</text>
      ${bars}
    </svg>
  `;
}

/** Clean accessible inline SVG donut chart for work location split */
export function renderLocationDonutChart(counts, labels) {
  const entries = [
    { key: 'office', count: finiteNumber(counts.office, 0, 0, 366), cls: 'seg-office', label: labels.office },
    { key: 'remote', count: finiteNumber(counts.remote, 0, 0, 366), cls: 'seg-remote', label: labels.remote },
    { key: 'direct', count: finiteNumber(counts.direct, 0, 0, 366), cls: 'seg-direct', label: labels.direct },
    { key: 'trip', count: finiteNumber(counts.trip, 0, 0, 366), cls: 'seg-trip', label: labels.trip },
  ].filter((e) => e.count > 0);

  const total = entries.reduce((sum, e) => sum + e.count, 0);
  if (total === 0) {
    return `<p class="chart-empty">${escapeHtml(labels.noData)}</p>`;
  }

  const r = 56;
  const cx = 80;
  const cy = 80;
  const circ = 2 * Math.PI * r;
  let offset = 0;

  const arcs = entries
    .map((e) => {
      const frac = e.count / total;
      const len = frac * circ;
      const el = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke-width="22" class="${e.cls}" stroke-dasharray="${len.toFixed(2)} ${(circ - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})"><title>${escapeHtml(e.label)}: ${e.count} (${Math.round(frac * 100)}%)</title></circle>`;
      offset += len;
      return el;
    })
    .join('');

  const unit = labels.dayUnit ? ` ${labels.dayUnit}` : '';
  const legend = entries
    .map((e) => {
      const pct = Math.round((e.count / total) * 100);
      return `<li class="donut-row">
        <span class="donut-left"><span class="legend-swatch ${e.cls}-sw"></span>${escapeHtml(e.label)}</span>
        <span class="donut-val tabular">${e.count}${escapeHtml(unit)} (${pct}%)</span>
      </li>`;
    })
    .join('');

  return `
    <div class="donut-wrap">
      <svg class="donut-svg" viewBox="0 0 160 160" width="160" height="160" role="img" aria-label="${escapeHtml(labels.title)}">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke-width="22" class="donut-track"/>
        ${arcs}
        <text x="${cx}" y="${cy - 2}" text-anchor="middle" class="donut-total">${total}</text>
        <text x="${cx}" y="${cy + 15}" text-anchor="middle" class="donut-sub">${escapeHtml(labels.dayUnit || 'days')}</text>
      </svg>
      <ul class="donut-list">${legend}</ul>
    </div>
  `;
}
