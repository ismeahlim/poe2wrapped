window.PoE2Wrapped = window.PoE2Wrapped || {};

(function (ns) {
  ns.$ = (id) => document.getElementById(id);

  ns.num = (v, d = 0) => {
    if (v === null || v === undefined || Number.isNaN(Number(v))) return '—';
    return Number(v).toLocaleString(undefined, { maximumFractionDigits: d });
  };

  ns.esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (m) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[m]));

  /* Reusable Div Component: KPI Card */
  ns.kpiCard = ({ label, value, sub = '', colorClass = '', gold = false, smallVal = false }) => `
    <div class="card ${gold ? 'card-gold' : ''}">
      <div class="kpi-label">${ns.esc(label)}</div>
      <div class="kpi-val ${colorClass}" ${smallVal ? 'style="font-size:1.05rem"' : ''}>${value}</div>
      ${sub ? `<div class="kpi-sub">${sub}</div>` : ''}
    </div>
  `;

  /* Reusable Div Component: Bar Chart (24-Hour or 7-Day) */
  ns.barChart = ({ title, values, labels, crimson = false }) => {
    const max = Math.max(...values, 1);
    return `
      <div class="card">
        <div class="kpi-label">${ns.esc(title)}</div>
        <div class="bar-chart-24">
          ${values
            .map((v, i) => {
              const lbl = labels ? labels[i] : i % 3 === 0 ? i : '';
              const tip = labels ? `${labels[i]} — ${v}` : `${i}:00 — ${v}`;
              const pct = Math.round((v / max) * 100);
              return `
                <div class="bar-col" title="${ns.esc(tip)}">
                  <div class="bar-fill ${crimson ? 'crimson' : ''}" style="height:${pct}%"></div>
                  <div class="bar-lbl">${ns.esc(lbl)}</div>
                </div>`;
            })
            .join('')}
        </div>
      </div>
    `;
  };

  /* Reusable Div Component: Flex Data Row */
  ns.divRow = ({ titleHtml, metaHtml = '', rightHtml = '' }) => `
    <div class="div-row">
      <div class="row-main">
        <div class="row-title">${titleHtml}</div>
        ${metaHtml ? `<div class="row-meta">${metaHtml}</div>` : ''}
      </div>
      ${rightHtml}
    </div>
  `;

  /* Reusable Div Component: Stat Pill */
  ns.statPill = (label, value, colorClass = '') => `
    <div class="stat-pill">
      <span>${ns.esc(label)}</span>
      <span class="${colorClass}">${value}</span>
    </div>
  `;
})(window.PoE2Wrapped);
