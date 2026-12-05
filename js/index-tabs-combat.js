window.PoE2Wrapped = window.PoE2Wrapped || {};
window.PoE2Wrapped.tabs = window.PoE2Wrapped.tabs || {};

(function (ns) {
  const { num, esc, kpiCard, barChart, divRow, statPill } = ns;

  // Cache for poe2_world_areas.json
  let areaDict = window.PoE2Wrapped.areaDict || {};

  // Load poe2_world_areas.json from the same folder
  fetch('./poe2_world_areas.json')
    .then((res) => (res.ok ? res.json() : {}))
    .then((data) => {
      areaDict = data || {};
      window.PoE2Wrapped.areaDict = areaDict;
    })
    .catch(() => {
      // Silently fallback to raw keys if JSON is missing
    });

  // Helper to resolve raw zone keys to readable display names
  function formatZone(rawKey) {
    if (!rawKey) return 'Unknown';
    const entry = areaDict[rawKey];
    const displayName = typeof entry === 'string' ? entry : entry && entry.name;

    if (displayName && displayName !== rawKey) {
      return `<span title="${esc(rawKey)}">${esc(displayName)}</span>`;
    }
    return esc(rawKey);
  }

  /* ---------------- TAB 3: MAPS & MECHANICS ---------------- */
  ns.tabs.tab3 = function (container, { scope }) {
    const d = scope.tab3_maps_mechanics || {};
    const out = d.instance_outcomes || {};
    const maps = d.top_endgame_maps || [];
    const mechs = Array.isArray(d.instanced_mechanics) ? d.instanced_mechanics : [];

    const mechsHtml =
      mechs
        .map((m) => {
          const pct = Math.min(100, m.survival_rate_pct || 0);
          return `
            <div class="card">
              <div class="card-header-flex">
                <strong class="c-unique">${esc(m.mechanic)}</strong>
                <span class="badge">${num(m.runs)} runs</span>
              </div>
              <div class="row-meta" style="margin-top:6px">Time: ${num(m.total_hours, 1)}h • Clean: ${num(m.clean_runs)} • Deaths: ${num(m.deaths)}</div>
              <div class="row-meta">Survival Rate: <strong class="c-emerald">${num(m.survival_rate_pct, 1)}%</strong></div>
              <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
            </div>`;
        })
        .join('') || '<div class="card row-meta">No instanced mechanic runs recorded.</div>';

    const mapsHtml =
      maps
        .map((m) =>
          divRow({
            titleHtml: `${formatZone(m.zone)} <span class="badge">Area Lv.${num(m.max_area_level)}</span>`,
            metaHtml: `Avg: ${esc(m.avg_duration_fmt || '—')} • Total: ${num(m.total_hours, 2)}h`,
            rightHtml: `
              <div class="row-stats">
                ${statPill('Runs', num(m.runs))}
                ${statPill('Clean', num(m.clean), 'c-emerald')}
                ${statPill('Rip Clear', num(m.survived_with_death), 'c-rare')}
                ${statPill('Void/Abnd', num((m.abandoned || 0) + (m.lost_to_void || 0)), 'c-vaal')}
              </div>`
          })
        )
        .join('') || '<div class="card row-meta">No endgame maps logged.</div>';

    container.innerHTML = `
      <div class="grid-kpi">
        ${kpiCard({ label: 'Combat Instances', value: num(out.total_combat_instances), gold: true })}
        ${kpiCard({ label: 'Clean Clears', value: num(out.clean_clear), colorClass: 'c-emerald' })}
        ${kpiCard({ label: 'Survived w/ Death', value: num(out.survived_with_death), colorClass: 'c-rare' })}
        ${kpiCard({ label: 'Abandoned / Void', value: num((out.abandoned || 0) + (out.lost_to_void || 0)), sub: `Emergency Portals: ${num(out.emergency_portals)}`, colorClass: 'c-vaal' })}
      </div>

      <div class="section-title poe-font">Instanced League Mechanics</div>
      <div class="grid-2">${mechsHtml}</div>

      <div class="section-title poe-font">Top Endgame Maps</div>
      <div class="div-list">${mapsHtml}</div>
    `;
  };

  /* ---------------- TAB 4: THE GRAVEYARD ---------------- */
  ns.tabs.tab4 = function (container, { scope }) {
    const d = scope.tab4_graveyard || {};
    const tilt = d.tilt_detection || {};
    const dHours = tilt.deaths_by_hour || Array(24).fill(0);

    const deadliestHtml =
      (d.deadliest_zones || [])
        .slice(0, 6)
        .map((z) =>
          divRow({
            titleHtml: formatZone(z.zone),
            rightHtml: `<span class="badge c-vaal">${num(z.deaths)} deaths</span>`
          })
        )
        .join('') || '<div class="row-meta">Zero deaths recorded!</div>';

    const deathLogHtml =
      (d.death_log || [])
        .slice(0, 30)
        .map((item) => {
          const lines = Array.isArray(item.preceding_dialogue) ? item.preceding_dialogue : [];
          const lastLine = lines.length ? lines[lines.length - 1] : null;
          const quote = lastLine
            ? `• <em>"${esc(lastLine.line)}" — ${esc(lastLine.speaker)}</em>`
            : '';
          return divRow({
            titleHtml: `<span class="c-vaal">${formatZone(item.zone)}</span> <span class="badge">${esc(item.char || '')}</span>`,
            metaHtml: `${esc(item.ts)} ${quote}`
          });
        })
        .join('') || '<div class="card row-meta">No death entries.</div>';

    container.innerHTML = `
      <div class="grid-kpi">
        ${kpiCard({ label: 'Total Deaths', value: num(d.total_deaths), colorClass: 'c-vaal', gold: true })}
        ${kpiCard({ label: 'Longest Deathless Streak', value: esc(d.longest_deathless_fmt || '—'), colorClass: 'c-emerald', smallVal: true })}
        ${kpiCard({ label: 'Late-Session Deaths (2h+)', value: num(tilt.late_session_deaths_2h_plus) })}
        ${kpiCard({ label: 'Witching Hour (00–05)', value: num(tilt.late_night_deaths_00_to_05) })}
      </div>

      <div class="grid-2" style="margin-top: 14px;">
        ${barChart({ title: 'Deaths by Hour of Day (Tilt Curve)', values: dHours, crimson: true })}
        <div class="card">
          <div class="kpi-label">Deadliest Zones</div>
          <div class="div-list" style="margin-top: 8px;">${deadliestHtml}</div>
        </div>
      </div>

      <div class="section-title poe-font">Death Log &amp; Last Words</div>
      <div class="div-list">${deathLogHtml}</div>
    `;
  };
})(window.PoE2Wrapped);
