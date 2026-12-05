window.PoE2Wrapped = window.PoE2Wrapped || {};
window.PoE2Wrapped.tabs = window.PoE2Wrapped.tabs || {};

(function (ns) {
  const { num, esc, kpiCard, barChart, divRow, statPill } = ns;

  /* ---------------- TAB 1: LEAGUE WRAPPED ---------------- */
  ns.tabs.tab1 = function (container, { scope }) {
    const d = scope.tab1_overview || {};
    const hours = d.peak_hours || Array(24).fill(0);
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const wdays = d.peak_weekdays || Array(7).fill(0);
    const cp = d.checkpoints || {};

    const bingesHtml =
      (d.top_binges || [])
        .map((b, idx) =>
          divRow({
            titleHtml: `#${idx + 1} Binge Session ${b.primary_char ? `<span class="badge">${esc(b.primary_char)}</span>` : ''}`,
            metaHtml: `${esc(b.start || '')} → ${esc(b.end || '')}`,
            rightHtml: statPill('Duration', esc(b.duration_fmt || '—'), 'c-unique')
          })
        )
        .join('') || '<div class="card row-meta">No marathon sessions recorded.</div>';

    const playedList = Array.isArray(cp.played) ? cp.played : [];
    const deathsList = Array.isArray(cp.deaths) ? cp.deaths : [];
    const passivesList = Array.isArray(cp.passives) ? cp.passives : [];

    const playedDetail = playedList.length
      ? playedList.map((p) => `${esc(p.char)}: ${esc(p.value)} (${esc(p.ts)})`).join('<br/>')
      : 'None recorded';

    container.innerHTML = `
      <div class="grid-kpi">
        ${kpiCard({ label: 'Active Combat', value: `${num(d.active_combat_hours, 1)}h`, sub: `Total Tracked: ${num(d.total_tracked_hours, 1)}h`, gold: true })}
        ${kpiCard({ label: 'Hideout & Town', value: `${num(d.hideout_town_hours, 1)}h`, sub: `AFK Idle: ${num(d.afk_idle_hours, 1)}h` })}
        ${kpiCard({ label: 'Active Days', value: num(d.active_days_count), sub: `Best Streak: ${num(d.daily_login_streak)} days` })}
        ${kpiCard({ label: 'Rage Quits', value: num(d.rage_quits_count), sub: `Disconnects: ${num(d.disconnects)}`, colorClass: 'c-vaal' })}
        ${kpiCard({ label: 'Maps Lost to Void', value: num(d.maps_lost_to_void_count), sub: 'Instance crashes / timeouts', colorClass: 'c-vaal' })}
      </div>

      <div class="grid-2" style="margin-top: 14px;">
        ${barChart({ title: 'Activity by Hour of Day (00–23)', values: hours })}
        ${barChart({ title: 'Activity by Day of Week', values: wdays, labels: days })}
      </div>

      <div class="section-title poe-font">Top Marathon Sessions &amp; Checkpoints</div>
      <div class="grid-2">
        <div class="div-list">${bingesHtml}</div>

        <div class="card">
          <div class="kpi-label">In-Game /played Checkpoints</div>
          <div class="div-list" style="margin-top: 8px;">
            ${divRow({ titleHtml: '/played Checks', metaHtml: playedDetail, rightHtml: `<span class="badge">${num(playedList.length)}</span>` })}
            ${divRow({ titleHtml: '/deaths Checks', rightHtml: `<span class="badge">${num(deathsList.length)}</span>` })}
            ${divRow({ titleHtml: '/passives Checks', rightHtml: `<span class="badge">${num(passivesList.length)}</span>` })}
          </div>
        </div>
      </div>
    `;
  };

  /* ---------------- TAB 2: JOURNEY & RESPECS ---------------- */
  ns.tabs.tab2 = function (container, { scope }) {
    const d = scope.tab2_journey || {};
    const splits = Array.isArray(d.campaign_splits) ? d.campaign_splits : [];
    const levelUpsCount = Array.isArray(d.level_ups) ? d.level_ups.length : num(d.level_ups);
    const respecs = d.respecs || {};

    const splitsHtml =
      splits
        .map((info) =>
          divRow({
            titleHtml: `${esc(info.stage_name || info.stage_code)} <span class="badge">${esc(info.stage_code || '')}</span>`,
            metaHtml: `First Entered: ${esc(info.first_entered || '—')}`,
            rightHtml: statPill('Active Time', esc(info.active_fmt || '—'))
          })
        )
        .join('') || '<div class="card row-meta">No campaign splits available.</div>';

    const refundsHtml =
      (respecs.top_refunded_nodes || [])
        .map((n) =>
          divRow({
            titleHtml: esc(n.node || 'Unknown Node'),
            rightHtml: `<span class="badge">${num(n.count)} refunds</span>`
          })
        )
        .join('') || '<div class="card row-meta">No refunded nodes recorded.</div>';

    container.innerHTML = `
      <div class="grid-kpi">
        ${kpiCard({ label: 'Max Level', value: num(d.max_level), sub: `Level-Ups Logged: ${num(levelUpsCount)}`, gold: true })}
        ${kpiCard({ label: 'First Endgame Map', value: esc(d.first_endgame_map_ts || 'Not reached'), smallVal: true })}
        ${kpiCard({ label: 'Total Respecs', value: num(respecs.total), sub: `Reg: ${num(respecs.regular_passives)} • Asc: ${num(respecs.ascendancy_nodes)}`, colorClass: 'c-rare' })}
      </div>

      <div class="section-title poe-font">Campaign &amp; Endgame Act Splits</div>
      <div class="div-list">${splitsHtml}</div>

      <div class="section-title poe-font">Top Refunded Passive Nodes</div>
      <div class="div-list">${refundsHtml}</div>
    `;
  };
})(window.PoE2Wrapped);
