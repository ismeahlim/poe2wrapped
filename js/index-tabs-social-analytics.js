window.PoE2Wrapped = window.PoE2Wrapped || {};
window.PoE2Wrapped.tabs = window.PoE2Wrapped.tabs || {};

(function (ns) {
  const { $, num, esc, kpiCard, divRow, statPill } = ns;

  /* ---------------- TAB 5: HIDEOUT & CO-OP ---------------- */
  ns.tabs.tab5 = function (container, { scope }) {
    const d = scope.tab5_hideout_coop || {};
    const inb = d.inbound_merchant || {};
    const out = d.outbound_shopping || {};
    const coop = d.coop || {};
    const layouts = Array.isArray(d.hideout_layouts) ? d.hideout_layouts : [];

    const layoutsHtml =
      layouts
        .map((h) =>
          divRow({
            titleHtml: esc(h.zone),
            metaHtml: `Time Spent: ${num(h.active_hours, 2)}h`,
            rightHtml: `<span class="badge">${num(h.visits)} visits</span>`
          })
        )
        .join('') || '<div class="card row-meta">No hideout visits recorded.</div>';

    const shoppersHtml =
      (inb.top_shoppers || [])
        .map((s) =>
          divRow({
            titleHtml: esc(s.player),
            rightHtml: `<span class="badge">${num(s.visits)} visits</span>`
          })
        )
        .join('') || '<div class="card row-meta">No inbound buyer data.</div>';

    const partnersHtml =
      (coop.all_partners || [])
        .map((p) =>
          divRow({
            titleHtml: esc(p.player || p.name),
            metaHtml: `Shared Zones: ${num(p.shared_zones || p.instances)}`,
            rightHtml: statPill('Co-op Time', esc(p.duration_fmt || (p.hours ? `${p.hours}h` : '—')))
          })
        )
        .join('') || '<div class="card row-meta">Solo self-found journey!</div>';

    container.innerHTML = `
      <div class="grid-kpi">
        ${kpiCard({ label: 'Primary Hideout', value: esc(d.primary_home_hideout || '—'), sub: `Avg Pitstop: ${esc(d.avg_pitstop_fmt || '—')}`, gold: true, smallVal: true })}
        ${kpiCard({ label: 'Inbound Buyers', value: num(inb.total_arrivals), sub: `Unique: ${num(inb.unique_shoppers)} • Repeat: ${num(inb.repeat_customers)}`, colorClass: 'c-gem' })}
        ${kpiCard({ label: 'Avg Buyer Browse', value: `${num(inb.avg_browse_sec, 1)}s` })}
        ${kpiCard({ label: 'Outbound Shopping', value: `${num(out.visits)} visits`, sub: `${num(out.total_hours, 1)}h spent in others' hideouts` })}
      </div>

      <div class="grid-2" style="margin-top: 14px;">
        <div>
          <div class="section-title poe-font">Hideout Layouts Used</div>
          <div class="div-list">${layoutsHtml}</div>
        </div>
        <div>
          <div class="section-title poe-font">Inbound Shoppers &amp; Co-op</div>
          <div class="div-list">${shoppersHtml}${partnersHtml}</div>
        </div>
      </div>
    `;
  };

  /* ---------------- TAB 6: NBA ANALYTICS ---------------- */
  /* ---------------- TAB 6: NBA ANALYTICS ---------------- */
  ns.tabs.tab6 = function (container, { scope, leaderboard }) {
    const nba = scope.tab6_nba_analytics || {};

    const expandableKpi = ({ label, value, sub, explain, colorClass = '', gold = false }) => `
      <details class="card ${gold ? 'card-gold' : ''} kpi-expandable">
        <summary>
          <div class="kpi-header-row">
            <div class="kpi-label" style="margin-bottom:0">${esc(label)}</div>
            <span class="kpi-hint" title="Click to expand explanation">?</span>
          </div>
          <div class="kpi-val ${colorClass}" style="margin-top:4px">${value}</div>
          <div class="kpi-sub">${sub}</div>
        </summary>
        <div class="kpi-explain">${explain}</div>
      </details>
    `;

    const boardHtml =
      (leaderboard || [])
        .map((r, i) =>
          divRow({
            titleHtml: `#${i + 1} ${esc(r.char_name)} <span class="badge">${esc(r.latest_class || '')}</span>`,
            metaHtml: `Lv.${num(r.max_level)} • Active: ${num(r.ACTIVE_HOURS, 1)}h • Clean Zones: ${num(r.CLEAN_ZONES)} • Deaths: ${num(r.DEATHS)}`,
            rightHtml: `
              <div class="row-stats">
                ${statPill('NetRtg', num(r.NetRtg, 1), 'c-rare')}
                ${statPill('TS%', `${num(r.TS_pct, 1)}%`, 'c-emerald')}
                ${statPill('USG%', `${num(r.USG_pct, 1)}%`)}
                ${statPill('LEBRON', num(r.Total_LEBRON, 2), 'c-unique')}
              </div>`
          })
        )
        .join('') || '<div class="card row-meta">No roster leaderboard available.</div>';

    container.innerHTML = `
      <div class="grid-kpi" style="align-items: start;">
        ${expandableKpi({
          label: 'Net Rating (NetRtg)',
          value: num(nba.NetRtg, 1),
          sub: `ORtg ${num(nba.ORtg, 1)} / DRtg ${num(nba.DRtg, 1)}`,
          colorClass: 'c-rare',
          gold: true,
          explain: '<strong>ORtg minus DRtg.</strong> Offensive Rating rewards clean clears, speed, and zone difficulty (SOS). Defensive Rating heavily penalizes deaths and emergency town portals—so only ultra-clean, tanky builds stay positive.'
        })}
        ${expandableKpi({
          label: 'Total LEBRON',
          value: num(nba.Total_LEBRON, 2),
          sub: `O: ${num(nba.O_LEBRON, 2)} • D: ${num(nba.D_LEBRON, 2)}`,
          colorClass: 'c-unique',
          explain: '<strong>Overall Roster Impact.</strong> Combines Offensive (O-LEBRON) and Defensive (D-LEBRON) value weighted by reliability and playtime relative to your account average.'
        })}
        ${expandableKpi({
          label: 'True Shooting (TS%)',
          value: `${num(nba.TS_pct, 1)}%`,
          sub: `TOV%: ${num(nba.TOV_pct, 1)}%`,
          colorClass: 'c-emerald',
          explain: '<strong>Clean Clear Efficiency.</strong> Percentage of combat zones completed cleanly without dying or abandoning. Scores near 98–100% reflect disciplined, deathless mapping.'
        })}
        ${expandableKpi({
          label: 'Pace & Usage',
          value: num(nba.PACE, 1),
          sub: `USG%: ${num(nba.USG_pct, 1)}% • SOS: ${num(nba.SOS_Mult, 2)}x`,
          explain: '<strong>Workload Share.</strong> <em>Pace</em> is combat zones cleared per hour. <em>USG%</em> is the share of your account\'s total combat instances played by this character (naturally lower when spread across 16 characters).'
        })}
      </div>

      <div class="section-title poe-font">Roster Advanced Analytics Leaderboard</div>
      <div class="div-list">${boardHtml}</div>
    `;
  };

  /* ---------------- TAB 7: RAW EVENT EXPLORER ---------------- */
  ns.tabs.tab7 = function (container) {
    const raw = ns.state.report?.tab7_raw_explorer || {};
    const opts = raw.filter_options || {};
    const allEvents = raw.events || [];
    const ex = ns.state.explorer;

    const filtered = allEvents.filter((ev) => {
      if (ex.type && ev.type !== ex.type) return false;
      if (ex.tag && ev.zone_tag !== ex.tag) return false;
      if (ex.conf && ev.char_confidence !== ex.conf) return false;
      if (ex.q) {
        const hay = JSON.stringify(ev).toLowerCase();
        if (!hay.includes(ex.q.toLowerCase())) return false;
      }
      return true;
    });

    const totalPages = Math.max(1, Math.ceil(filtered.length / ex.pageSize));
    if (ex.page > totalPages) ex.page = totalPages;
    const slice = filtered.slice((ex.page - 1) * ex.pageSize, ex.page * ex.pageSize);

    const rowsHtml = slice
      .map((ev) =>
        divRow({
          titleHtml: `<span class="badge">${esc(ev.type)}</span> ${esc(ev.detail || ev.zone || '')}`,
          metaHtml: `${esc(ev.ts || '')} • Char: ${esc(ev.char || '—')} • Tag: ${esc(ev.zone_tag || '—')}`,
          rightHtml: `<span class="badge">${esc(ev.char_confidence || '')}</span>`
        })
      )
      .join('');

    container.innerHTML = `
      <div class="filter-bar">
        <select id="exType"><option value="">All Event Types</option>${(opts.types || []).map((t) => `<option value="${esc(t)}" ${ex.type === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
        <select id="exTag"><option value="">All Zone Tags</option>${(opts.zone_tags || []).map((t) => `<option value="${esc(t)}" ${ex.tag === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
        <select id="exConf"><option value="">All Confidences</option>${(opts.confidences || []).map((c) => `<option value="${esc(c)}" ${ex.conf === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
        <input type="text" id="exQuery" class="input-box" placeholder="Search zones, dialogue, characters..." value="${esc(ex.q)}" />
      </div>

      <div class="pagination-bar">
        <div class="row-meta">Showing ${num(slice.length)} of ${num(filtered.length)} matching events</div>
        <div class="pagination-controls">
          <button type="button" class="btn" id="prevPg" ${ex.page <= 1 ? 'disabled' : ''}>Prev</button>
          <span class="row-meta">Page ${ex.page} / ${totalPages}</span>
          <button type="button" class="btn" id="nextPg" ${ex.page >= totalPages ? 'disabled' : ''}>Next</button>
        </div>
      </div>

      <div class="div-list">${rowsHtml}</div>
    `;

    $('exType').onchange = (e) => { ex.type = e.target.value; ex.page = 1; ns.tabs.tab7(container); };
    $('exTag').onchange = (e) => { ex.tag = e.target.value; ex.page = 1; ns.tabs.tab7(container); };
    $('exConf').onchange = (e) => { ex.conf = e.target.value; ex.page = 1; ns.tabs.tab7(container); };
    $('exQuery').oninput = (e) => { ex.q = e.target.value; ex.page = 1; ns.tabs.tab7(container); };
    $('prevPg').onclick = () => { if (ex.page > 1) { ex.page--; ns.tabs.tab7(container); } };
    $('nextPg').onclick = () => { if (ex.page < totalPages) { ex.page++; ns.tabs.tab7(container); } };
  };
})(window.PoE2Wrapped);
