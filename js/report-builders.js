/**
 * PoE2 Wrapped — Stage 2 Tab Aggregators & Report Orchestrator
 * Port of `02-0-to-html-json.py` through `02-7-to-tab-json.py`
 * Requires `js/report-shared.js` to be loaded first.
 */
(function (root) {
  "use strict";

  const ns = (root.PoE2Wrapped = root.PoE2Wrapped || {});

  // ==========================================
  // TAB 1: OVERVIEW (02-1-to-tab-json.py)
  // ==========================================
  function buildTab1Overview(state, shared) {
    const sortedDays = state.login_dates;
    let longestStreak = 0;
    let curStreak = 0;
    let prevDayMs = null;
    const MS_PER_DAY = 86400000;

    for (const dStr of sortedDays) {
      const y = Number(dStr.slice(0, 4));
      const m = Number(dStr.slice(5, 7)) - 1;
      const d = Number(dStr.slice(8, 10));
      const dayMs = Date.UTC(y, m, d);

      if (prevDayMs !== null && Math.round((dayMs - prevDayMs) / MS_PER_DAY) === 1) {
        curStreak += 1;
      } else {
        curStreak = 1;
      }
      longestStreak = Math.max(longestStreak, curStreak);
      prevDayMs = dayMs;
    }

    const activeSec = state.active_combat_sec;
    const hideoutSec = state.hideout_town_sec;
    const afkSec = state.afk_idle_sec;
    const binges = state.binge_sessions;

    return {
      active_combat_hours: shared.fmtHours(activeSec),
      hideout_town_hours: shared.fmtHours(hideoutSec),
      afk_idle_hours: shared.fmtHours(afkSec),
      total_tracked_hours: shared.fmtHours(activeSec + hideoutSec + afkSec),
      longest_binge: binges.length > 0 ? binges[0] : null,
      top_binges: binges.slice(0, 5),
      daily_login_streak: longestStreak,
      active_days_count: sortedDays.length,
      peak_hours: state.hourly_active_sec.map((h) => shared.round2(h / 3600.0)),
      peak_weekdays: state.weekday_active_sec.map((w) =>
        shared.round2(w / 3600.0)
      ),
      disconnects: state.disconnects,
      rage_quits_count: state.rage_quits.length,
      rage_quits: state.rage_quits,
      maps_lost_to_void_count: state.void_maps.length,
      maps_lost_to_void: state.void_maps,
      checkpoints: state.checkpoints,
    };
  }

  // ==========================================
  // TAB 2: JOURNEY & RESPECS (02-2-to-tab-json.py)
  // ==========================================
  function buildTab2Journey(state, shared) {
    const actActiveSec = state.act_active_sec;
    const firstActTs = state.first_act_ts;

    const campaignSplits = [];
    for (const [code, label] of shared.ACT_ORDER) {
      const sec = actActiveSec.get(code) || 0;
      if (sec > 0 || Object.prototype.hasOwnProperty.call(firstActTs, code)) {
        campaignSplits.push({
          stage_code: code,
          stage_name: label,
          first_entered: firstActTs[code] || null,
          active_sec: shared.round1(sec),
          active_fmt: shared.fmtDuration(sec),
        });
      }
    }

    const reg = state.respec_regular;
    const asc = state.respec_ascendancy;

    return {
      max_level: state.max_level,
      level_ups: state.level_ups,
      first_endgame_map_ts: state.first_endgame_ts,
      campaign_splits: campaignSplits,
      respecs: {
        total: reg + asc,
        regular_passives: reg,
        ascendancy_nodes: asc,
        top_refunded_nodes: shared
          .mostCommonEntries(state.respec_nodes, 15)
          .map(([node, count]) => ({ node, count })),
      },
    };
  }

  // ==========================================
  // TAB 3: MAPS & MECHANICS (02-3-to-tab-json.py)
  // ==========================================
  function buildTab3MapsMechanics(state, shared) {
    const instances = state.resolved_instances;

    let cleanZones = 0;
    let dirtyZones = 0;
    let abandonedZones = 0;
    let voidCount = 0;

    const mapStats = new Map();
    const mechStats = new Map();

    for (const inst of instances) {
      const outcome = inst.outcome;
      if (outcome === "clean") cleanZones += 1;
      else if (outcome === "survived_with_death") dirtyZones += 1;
      else if (outcome === "abandoned") abandonedZones += 1;
      else if (outcome === "lost_to_void") voidCount += 1;

      if (inst.zone_tag === "[Endgame Map]") {
        if (!mapStats.has(inst.zone)) {
          mapStats.set(inst.zone, {
            zone: inst.zone,
            runs: 0,
            total_sec: 0.0,
            clean: 0,
            survived_with_death: 0,
            abandoned: 0,
            lost_to_void: 0,
            max_area_level: 0,
          });
        }
        const ms = mapStats.get(inst.zone);
        ms.runs += 1;
        ms.total_sec += inst.active_sec;
        ms[outcome] += 1;
        if (typeof inst.area_level === "number") {
          ms.max_area_level = Math.max(ms.max_area_level, inst.area_level);
        }
      }

      const mech = inst.mechanic;
      if (mech) {
        if (!mechStats.has(mech)) {
          mechStats.set(mech, {
            mechanic: mech,
            runs: 0,
            total_sec: 0.0,
            clean_runs: 0,
            deaths: 0,
          });
        }
        const mcs = mechStats.get(mech);
        mcs.runs += 1;
        mcs.total_sec += inst.active_sec;
        mcs.deaths += inst.deaths;
        if (outcome === "clean") {
          mcs.clean_runs += 1;
        }
      }
    }

    const topMaps = Array.from(mapStats.values())
      .sort((a, b) => b.runs - a.runs || b.total_sec - a.total_sec)
      .map((ms) => {
        const avgSec = ms.runs ? ms.total_sec / ms.runs : 0.0;
        return {
          ...ms,
          total_hours: shared.fmtHours(ms.total_sec),
          avg_duration_sec: shared.round1(avgSec),
          avg_duration_fmt: shared.fmtDuration(avgSec),
        };
      });

    const mechanicsList = Array.from(mechStats.values())
      .sort((a, b) => b.runs - a.runs || b.total_sec - a.total_sec)
      .map((mcs) => {
        const survRate = mcs.runs
          ? shared.round1((mcs.clean_runs / mcs.runs) * 100)
          : 0.0;
        return {
          ...mcs,
          total_hours: shared.fmtHours(mcs.total_sec),
          survival_rate_pct: survRate,
        };
      });

    return {
      instance_outcomes: {
        total_combat_instances: instances.length,
        clean_clear: cleanZones,
        survived_with_death: dirtyZones,
        abandoned: abandonedZones,
        lost_to_void: voidCount,
        emergency_portals: state.emergency_portals,
      },
      top_endgame_maps: topMaps,
      instanced_mechanics: mechanicsList,
    };
  }

  // ==========================================
  // TAB 4: GRAVEYARD (02-4-to-tab-json.py)
  // ==========================================
  function buildTab4Graveyard(state, shared) {
    const deaths = state.deaths;
    const deathsByHour = state.deaths_by_hour;
    const deathZoneCounts = new Map();

    for (const d of deaths) {
      if (d.zone) {
        deathZoneCounts.set(d.zone, (deathZoneCounts.get(d.zone) || 0) + 1);
      }
    }

    const lateNightDeaths = deathsByHour
      .slice(0, 6)
      .reduce((acc, v) => acc + v, 0);

    return {
      total_deaths: deaths.length,
      longest_deathless_sec: shared.round1(state.longest_deathless_sec),
      longest_deathless_fmt: shared.fmtDuration(state.longest_deathless_sec),
      deadliest_zones: shared
        .mostCommonEntries(deathZoneCounts, 10)
        .map(([zone, count]) => ({ zone, deaths: count })),
      tilt_detection: {
        deaths_by_hour: deathsByHour,
        late_session_deaths_2h_plus: state.deaths_late_session,
        late_night_deaths_00_to_05: lateNightDeaths,
      },
      death_log: deaths,
    };
  }

  // ==========================================
  // TAB 5: HIDEOUT & CO-OP (02-5-to-tab-json.py)
  // ==========================================
  function buildTab5HideoutCoop(state, shared) {
    const hhVisits = state.home_hideout_visits;
    const hhTime = state.home_hideout_time;
    const pitstops = state.hideout_pitstops;
    const visitors = state.inbound_visitors;
    const browseDurs = state.inbound_browse_durations;
    const coopPartners = state.coop_partners;
    const coopSec = state.coop_shared_sec;

    const topHideout = shared.mostCommonEntries(hhVisits, 1);
    const primaryHideout = topHideout.length > 0 ? topHideout[0][0] : null;

    const avgPitstopSec =
      pitstops.length > 0
        ? shared.round1(pitstops.reduce((a, b) => a + b, 0) / pitstops.length)
        : 0.0;

    let totalArrivals = 0;
    let repeatBuyers = 0;
    for (const cnt of visitors.values()) {
      totalArrivals += cnt;
      if (cnt > 1) repeatBuyers += 1;
    }

    const avgBrowseSec =
      browseDurs.length > 0
        ? shared.round1(
            browseDurs.reduce((a, b) => a + b, 0) / browseDurs.length
          )
        : 0.0;

    const topCoop = shared.mostCommonEntries(coopPartners, 1);
    const bestCoop = topCoop.length > 0 ? topCoop[0] : null;

    return {
      primary_home_hideout: primaryHideout,
      hideout_layouts: shared.mostCommonEntries(hhVisits).map(([z, visits]) => ({
        zone: z,
        visits,
        active_hours: shared.fmtHours(hhTime.get(z) || 0),
      })),
      avg_pitstop_sec: avgPitstopSec,
      avg_pitstop_fmt: shared.fmtDuration(avgPitstopSec),
      inbound_merchant: {
        total_arrivals: totalArrivals,
        unique_shoppers: visitors.size,
        repeat_customers: repeatBuyers,
        avg_browse_sec: avgBrowseSec,
        peak_shop_hours: state.inbound_peak_hours,
        top_shoppers: shared
          .mostCommonEntries(visitors, 10)
          .map(([player, visits]) => ({ player, visits })),
      },
      outbound_shopping: {
        visits: state.outbound_visits,
        total_hours: shared.fmtHours(state.outbound_sec),
      },
      coop: {
        best_duo: bestCoop
          ? {
              player: bestCoop[0],
              encounters: bestCoop[1],
              shared_hours: shared.fmtHours(coopSec.get(bestCoop[0]) || 0),
            }
          : null,
        all_partners: shared
          .mostCommonEntries(coopPartners, 10)
          .map(([player, encounters]) => ({
            player,
            encounters,
            shared_hours: shared.fmtHours(coopSec.get(player) || 0),
          })),
      },
    };
  }

  // ==========================================
  // TAB 6: NBA ANALYTICS (02-6-to-tab-json.py)
  // ==========================================
  function buildTab6NbaAnalytics(state, shared) {
    const instances = state.resolved_instances;
    const poss = instances.length;
    const activeHours = state.active_combat_sec / 3600.0;
    const pace = activeHours > 0 ? shared.round2(poss / activeHours) : 0.0;

    const maxLvl = state.max_level;
    const sosMult = shared.round3(0.5 + Math.pow(maxLvl / 100.0, 1.5));

    let cleanZones = 0;
    let clutchRuns = 0;
    for (const inst of instances) {
      if (inst.outcome === "clean") {
        cleanZones += 1;
        if (inst.mechanic) clutchRuns += 1;
      }
    }

    const lvlUpsCount = state.level_ups.length;
    const deathsCount = state.deaths.length;
    const portals = state.emergency_portals;
    const tradeEvents = state.trade_events_count;
    const outboundVisits = state.outbound_visits;

    const ortg =
      poss > 0
        ? shared.round1(
            (((lvlUpsCount * 1.5 + cleanZones * 0.8 + tradeEvents * 0.2) /
              poss) *
              100.0) *
              sosMult
          )
        : 0.0;

    const drtg =
      poss > 0
        ? shared.round1(
            100.0 + (((deathsCount * 25 + portals * 5) / poss) * 100.0) / sosMult
          )
        : 100.0;

    const netRtg = shared.round1(ortg - drtg);
    const tsPct =
      poss + tradeEvents > 0
        ? shared.round1(
            ((cleanZones + outboundVisits) / (poss + tradeEvents)) * 100.0
          )
        : 0.0;

    const tovPct = poss > 0 ? shared.round1((deathsCount / poss) * 100.0) : 0.0;

    let lvl90Plus = 0;
    for (const lu of state.level_ups) {
      if (typeof lu.level === "number" && lu.level >= 90) {
        lvl90Plus += 1;
      }
    }
    const clutchPts = clutchRuns + lvl90Plus;
    const rel = shared.round3(Math.min(1.0, Math.pow(maxLvl / 85.0, 2)));

    return {
      POSS: poss,
      MIN: shared.round1(state.active_combat_sec / 60.0),
      ACTIVE_HOURS: shared.round2(activeHours),
      PACE: pace,
      TRADE_EVENTS: tradeEvents,
      CLEAN_ZONES: cleanZones,
      DEATHS: deathsCount,
      EMERGENCY_PORTALS: portals,
      SOS_Mult: sosMult,
      ORtg: ortg,
      DRtg: drtg,
      NetRtg: netRtg,
      TS_pct: tsPct,
      TOV_pct: tovPct,
      CLUTCH: clutchPts,
      REL: rel,
    };
  }

  function finalizeRosterLebron(modeViews, ownedChars, shared) {
    const acctNba = modeViews.account.tab6_nba_analytics;
    const acctDenom = acctNba.POSS + acctNba.TRADE_EVENTS;

    const activeMetrics = Object.keys(ownedChars)
      .map((c) => modeViews.characters[c].tab6_nba_analytics)
      .filter((m) => m.POSS > 0);

    let avgOrtg, avgDrtg;
    if (activeMetrics.length > 0) {
      avgOrtg =
        activeMetrics.reduce((acc, m) => acc + m.ORtg, 0) /
        activeMetrics.length;
      avgDrtg =
        activeMetrics.reduce((acc, m) => acc + m.DRtg, 0) /
        activeMetrics.length;
    } else {
      avgOrtg = acctNba.ORtg;
      avgDrtg = acctNba.DRtg;
    }

    acctNba.USG_pct = 100.0;
    acctNba.O_LEBRON = 0.0;
    acctNba.D_LEBRON = 0.0;
    acctNba.Total_LEBRON = 0.0;

    const rosterRows = [];
    for (const [cName, cMeta] of Object.entries(ownedChars)) {
      const cView = modeViews.characters[cName];
      const m = cView.tab6_nba_analytics;
      const usg =
        acctDenom > 0
          ? shared.round1(((m.POSS + m.TRADE_EVENTS) / acctDenom) * 100.0)
          : 0.0;
      const oLebron = shared.round2((m.ORtg - avgOrtg) * m.REL);
      const dLebron = shared.round2((avgDrtg - m.DRtg) * m.REL);
      const totLebron = shared.round2(oLebron + dLebron);

      m.USG_pct = usg;
      m.O_LEBRON = oLebron;
      m.D_LEBRON = dLebron;
      m.Total_LEBRON = totLebron;

      rosterRows.push({
        char_name: cName,
        base_class: cMeta.base_class,
        latest_class: cMeta.latest_class,
        classes_seen: cMeta.classes_seen,
        max_level: cMeta.max_level,
        active_hours: cView.tab1_overview.active_combat_hours,
        deaths: cView.tab4_graveyard.total_deaths,
        respecs: cView.tab2_journey.respecs.total,
        ...m,
      });
    }

    rosterRows.sort(
      (a, b) => b.Total_LEBRON - a.Total_LEBRON || b.ACTIVE_HOURS - a.ACTIVE_HOURS
    );
    return rosterRows;
  }

  // ==========================================
  // TAB 7: RAW EXPLORER (02-7-to-tab-json.py)
  // ==========================================
  function buildTab7RawExplorer(events) {
    const types = new Set();
    const zoneTags = new Set();
    const confidences = new Set();

    for (const ev of events) {
      if (ev.type) types.add(ev.type);
      if (ev.zone_tag) zoneTags.add(ev.zone_tag);
      if (ev.char_confidence) confidences.add(ev.char_confidence);
    }

    return {
      total_events: events.length,
      filter_options: {
        types: Array.from(types).sort(),
        zone_tags: Array.from(zoneTags).sort(),
        confidences: Array.from(confidences).sort(),
      },
      events,
    };
  }

  // ==========================================
  // FULL REPORT ORCHESTRATOR (02-0-to-html-json.py)
  // ==========================================
  function buildSliceTabs(events, ownedChars, targetChar, verifiedOnly, shared) {
    const state = shared.buildTimelineState(
      events,
      ownedChars,
      targetChar,
      verifiedOnly
    );
    return {
      tab1_overview: buildTab1Overview(state, shared),
      tab2_journey: buildTab2Journey(state, shared),
      tab3_maps_mechanics: buildTab3MapsMechanics(state, shared),
      tab4_graveyard: buildTab4Graveyard(state, shared),
      tab5_hideout_coop: buildTab5HideoutCoop(state, shared),
      tab6_nba_analytics: buildTab6NbaAnalytics(state, shared),
    };
  }

  async function buildWrappedReport(eventsPayload, options = {}) {
    const shared = ns.reportShared;
    if (!shared) {
      throw new Error(
        "PoE2Wrapped.reportShared is not loaded. Include js/report-shared.js first."
      );
    }

    const onProgress =
      typeof options.onProgress === "function" ? options.onProgress : null;

    const events = Array.isArray(eventsPayload)
      ? eventsPayload
      : eventsPayload.events || [];
    const sourceSchemaVersion = Array.isArray(eventsPayload)
      ? "1.2"
      : eventsPayload.schema_version || "1.2";

    if (onProgress) onProgress({ stage: "Detecting characters...", percent: 15 });
    await new Promise((r) => setTimeout(r, 0));

    const ownedChars = shared.detectOwnedCharacters(events);
    const charNames = Object.keys(ownedChars);
    const totalSlices = 2 * (1 + charNames.length);
    let completedSlices = 0;

    const modesOutput = {};
    for (const [modeKey, verFlag] of [
      ["all", false],
      ["verified", true],
    ]) {
      if (onProgress) {
        onProgress({
          stage: `Aggregating [${modeKey.toUpperCase()}] account analytics...`,
          percent: 20 + Math.round((completedSlices / Math.max(1, totalSlices)) * 70),
        });
        await new Promise((r) => setTimeout(r, 0));
      }

      const acctTabs = buildSliceTabs(
        events,
        ownedChars,
        null,
        verFlag,
        shared
      );
      completedSlices += 1;

      const charTabs = {};
      for (const cName of charNames) {
        if (onProgress) {
          onProgress({
            stage: `Aggregating [${modeKey.toUpperCase()}] ${cName}...`,
            percent:
              20 + Math.round((completedSlices / Math.max(1, totalSlices)) * 70),
          });
          await new Promise((r) => setTimeout(r, 0));
        }
        charTabs[cName] = buildSliceTabs(
          events,
          ownedChars,
          cName,
          verFlag,
          shared
        );
        completedSlices += 1;
      }

      const modeBundle = {
        account: acctTabs,
        characters: charTabs,
      };
      modeBundle.roster_leaderboard = finalizeRosterLebron(
        modeBundle,
        ownedChars,
        shared
      );
      modesOutput[modeKey] = modeBundle;
    }

    if (onProgress) {
      onProgress({ stage: "Indexing Raw Explorer...", percent: 95 });
      await new Promise((r) => setTimeout(r, 0));
    }

    const report = {
      report_schema_version: "2.0",
      generated_at: shared.formatNowTs(),
      source_schema_version: sourceSchemaVersion,
      source_total_events: events.length,
      owned_characters: ownedChars,
      modes: modesOutput,
      tab7_raw_explorer: buildTab7RawExplorer(events),
    };

    if (onProgress) {
      onProgress({ stage: "Complete!", percent: 100 });
    }

    return report;
  }

  ns.buildWrappedReport = buildWrappedReport;
})(window);

