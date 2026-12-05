/**
 * PoE2 Wrapped — Stage 2 Shared Timeline State & Helper Functions
 * Port of `02-9-shared.py`
 */
(function (root) {
  "use strict";

  const ns = (root.PoE2Wrapped = root.PoE2Wrapped || {});

  const HIDEOUT_CAP_SEC = 900; // 15 minutes max active hideout/town per gap
  const RAGE_QUIT_SEC = 60; // Session end <= 60s after DEATH

  const COMBAT_TAGS = new Set([
    "[Endgame Map]",
    "[Campaign / Instance]",
    "[League Instance]",
  ]);
  const DOWNTIME_TAGS = new Set([
    "[Home Hideout]",
    "[Other Hideout]",
    "[Town Hub]",
  ]);
  const TOWN_ZONES = new Set(["IncursionHubEndgame"]);

  const ACT_ORDER = [
    ["G1", "Act 1"],
    ["G2", "Act 2"],
    ["G3", "Act 3"],
    ["G4", "Act 4"],
    ["P1", "Interlude 1"],
    ["P2", "Interlude 2"],
    ["P3", "Interlude 3"],
    ["ENDGAME", "Endgame Maps"],
  ];

  // ==========================================
  // DATE & FORMATTING HELPERS
  // ==========================================
  function parseTs(tsStr) {
    // tsStr: "YYYY/MM/DD HH:MM:SS" -> UTC Date object
    const y = Number(tsStr.slice(0, 4));
    const mo = Number(tsStr.slice(5, 7)) - 1;
    const d = Number(tsStr.slice(8, 10));
    const h = Number(tsStr.slice(11, 13));
    const mi = Number(tsStr.slice(14, 16));
    const s = Number(tsStr.slice(17, 19));
    return new Date(Date.UTC(y, mo, d, h, mi, s));
  }

  function formatDateYMD(dt) {
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
    const d = String(dt.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function formatTsStr(dt) {
    const y = dt.getUTCFullYear();
    const mo = String(dt.getUTCMonth() + 1).padStart(2, "0");
    const d = String(dt.getUTCDate()).padStart(2, "0");
    const h = String(dt.getUTCHours()).padStart(2, "0");
    const mi = String(dt.getUTCMinutes()).padStart(2, "0");
    const s = String(dt.getUTCSeconds()).padStart(2, "0");
    return `${y}/${mo}/${d} ${h}:${mi}:${s}`;
  }

  function formatNowTs() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return (
      `${now.getFullYear()}/${pad(now.getMonth() + 1)}/${pad(now.getDate())} ` +
      `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
    );
  }

  // Python weekday(): Monday = 0 .. Sunday = 6
  function pyWeekday(dt) {
    return (dt.getUTCDay() + 6) % 7;
  }

  function round1(val) {
    return Math.round((val + Number.EPSILON) * 10) / 10;
  }

  function round2(val) {
    return Math.round((val + Number.EPSILON) * 100) / 100;
  }

  function round3(val) {
    return Math.round((val + Number.EPSILON) * 1000) / 1000;
  }

  function fmtHours(seconds) {
    return round2(seconds / 3600.0);
  }

  function fmtDuration(seconds) {
    const s = Math.round(seconds);
    const h = Math.floor(s / 3600);
    const rem = s % 3600;
    const m = Math.floor(rem / 60);
    const sec = rem % 60;
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m ${sec}s`;
    return `${sec}s`;
  }

  // ==========================================
  // ZONE & ENTITY EXTRACTION HELPERS
  // ==========================================
  function normalizeZoneTag(zone, zoneTag) {
    if (!zoneTag) return zoneTag;
    if (zone && (zone.endsWith("_town") || TOWN_ZONES.has(zone))) {
      return "[Town Hub]";
    }
    return zoneTag;
  }

  const CHAR_PARTS_RE = /^(.+?)\s*\(([^)]+)\)$/;
  function extractCharParts(charField) {
    if (!charField) return [null, null];
    const trimmed = charField.trim();
    const m = CHAR_PARTS_RE.exec(trimmed);
    if (m) return [m[1].trim(), m[2].trim()];
    return [trimmed, null];
  }

  const PLAYER_DETAIL_RE = /\]\s*(.+?)(?:\s+has\s+(?:joined|left)|$)/;
  function extractPlayerFromEvent(ev) {
    for (const key of ["player", "player_name", "visitor", "target", "name"]) {
      if (ev[key]) return String(ev[key]).trim();
    }
    const detail = ev.detail || "";
    const m = PLAYER_DETAIL_RE.exec(detail);
    if (m) return m[1].trim();
    return detail.trim() || "Unknown Player";
  }

  const CHECKPOINT_DETAIL_RE = /\]\s*(.+)$/;
  function extractCheckpointValue(ev) {
    for (const key of ["value", "played", "deaths", "passives", "raw_value"]) {
      if (ev[key] !== undefined && ev[key] !== null) return String(ev[key]);
    }
    const detail = ev.detail || "";
    const m = CHECKPOINT_DETAIL_RE.exec(detail);
    return m ? m[1].trim() : detail;
  }

  function classifyCampaignStage(zone, zoneTag) {
    if (zoneTag === "[Endgame Map]") return "ENDGAME";
    if (!zone) return "OTHER";
    for (const prefix of ["G1", "G2", "G3", "G4", "P1", "P2", "P3"]) {
      if (zone.startsWith(`${prefix}_`)) return prefix;
    }
    return "OTHER";
  }

  function classifyMechanic(ev) {
    if (ev.league_mechanic) return ev.league_mechanic;
    const zone = ev.zone || "";
    if (zone.startsWith("MapUberBoss_") || zone.includes("Citadel")) {
      return "Pinnacle Citadel";
    }
    return null;
  }

  // ==========================================
  // COUNTER HELPERS
  // ==========================================
  function incMap(map, key, delta = 1) {
    map.set(key, (map.get(key) || 0) + delta);
  }

  function mostCommonEntries(map, limit = null) {
    const arr = Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
    return limit !== null ? arr.slice(0, limit) : arr;
  }

  // ==========================================
  // OWNED CHARACTER DETECTION
  // ==========================================
  function detectOwnedCharacters(events) {
    const chars = Object.create(null);
    for (const ev of events) {
      if (ev.scope !== "character") continue;
      const [cName, cClass] = extractCharParts(ev.char);
      if (!cName) continue;

      if (!chars[cName]) {
        chars[cName] = {
          char_name: cName,
          classes_seen: [],
          base_class: null,
          latest_class: null,
          max_level: 1,
          first_seen: ev.ts,
          last_seen: ev.ts,
          total_events: 0,
        };
      }
      const info = chars[cName];
      info.last_seen = ev.ts;
      info.total_events += 1;
      if (cClass && !info.classes_seen.includes(cClass)) {
        info.classes_seen.push(cClass);
        if (info.base_class === null) info.base_class = cClass;
        info.latest_class = cClass;
      }
      if (ev.type === "LEVEL_UP" && typeof ev.level === "number") {
        info.max_level = Math.max(info.max_level, ev.level);
      }
    }
    return chars;
  }

  // ==========================================
  // DETERMINISTIC TIMELINE STATE BUILDER
  // ==========================================
  function buildTimelineState(
    events,
    ownedChars,
    targetChar = null,
    verifiedOnly = false
  ) {
    const hasOwned = (cName) =>
      cName !== null && Object.prototype.hasOwnProperty.call(ownedChars, cName);

    function matches(cName, conf) {
      if (!hasOwned(cName)) return false;
      if (targetChar !== null && cName !== targetChar) return false;
      if (verifiedOnly && conf !== "verified") return false;
      return true;
    }

    let currentChar = null;
    let currentZone = null;
    let currentTag = null;
    let currentConf = null;
    let inSession = false;
    let sessionStartDt = null;
    const sessionChars = new Map();
    let lastDeathDt = null;
    let lastDeathChar = null;
    let lastDeathZone = null;

    let activeCombatSec = 0.0;
    let hideoutTownSec = 0.0;
    let afkIdleSec = 0.0;

    const bingeSessions = [];
    const loginDates = new Set();
    const hourlyActiveSec = new Array(24).fill(0.0);
    const weekdayActiveSec = new Array(7).fill(0.0);

    let disconnects = 0;
    const rageQuits = [];
    const checkpoints = { played: [], deaths: [], passives: [] };

    const instances = new Map();
    const instanceOrder = [];
    let activeInstanceKey = null;
    let lastCombatInstanceKey = null;
    let emergencyPortals = 0;

    const levelUps = [];
    const actActiveSec = new Map();
    const firstActTs = Object.create(null);
    let firstEndgameTs = null;
    let respecRegular = 0;
    let respecAscendancy = 0;
    const respecNodes = new Map();

    const deaths = [];
    const recentCombatDialogue = [];
    let combatStreakSec = 0.0;
    let longestDeathlessSec = 0.0;
    const deathsByHour = new Array(24).fill(0);
    let deathsLateSession = 0;

    const homeHideoutVisits = new Map();
    const homeHideoutTime = new Map();
    const hideoutPitstops = [];
    let outboundVisits = 0;
    let outboundSec = 0.0;

    const inboundVisitors = new Map();
    const inboundBrowseDurations = [];
    const inboundPeakHours = new Array(24).fill(0);
    const activeVisitors = new Map();

    const coopPartners = new Map();
    const coopSharedSec = new Map();
    const activeCoop = new Map();
    let tradeEventsCount = 0;

    let prevTs = null;

    for (let idx = 0; idx < events.length; idx++) {
      const ev = events[idx];
      const ts = parseTs(ev.ts);
      const etype = ev.type;
      const scope = ev.scope;
      const conf = ev.char_confidence || null;
      const [cName] = extractCharParts(ev.char);

      if (idx > 0 && prevTs !== null) {
        const delta = Math.max(0.0, (ts.getTime() - prevTs.getTime()) / 1000.0);

        if (inSession && delta > 0 && matches(currentChar, currentConf)) {
          if (COMBAT_TAGS.has(currentTag)) {
            activeCombatSec += delta;
            combatStreakSec += delta;
            longestDeathlessSec = Math.max(longestDeathlessSec, combatStreakSec);
            hourlyActiveSec[prevTs.getUTCHours()] += delta;
            weekdayActiveSec[pyWeekday(prevTs)] += delta;
            loginDates.add(formatDateYMD(prevTs));

            const stage = classifyCampaignStage(
              currentZone || "",
              currentTag || ""
            );
            incMap(actActiveSec, stage, delta);

            if (activeInstanceKey && instances.has(activeInstanceKey)) {
              instances.get(activeInstanceKey).active_sec += delta;
            }

            for (const partner of activeCoop.keys()) {
              incMap(coopSharedSec, partner, delta);
            }
          } else if (DOWNTIME_TAGS.has(currentTag)) {
            const activePart = Math.min(delta, HIDEOUT_CAP_SEC);
            const afkPart = Math.max(0.0, delta - HIDEOUT_CAP_SEC);
            hideoutTownSec += activePart;
            afkIdleSec += afkPart;
            hourlyActiveSec[prevTs.getUTCHours()] += activePart;
            weekdayActiveSec[pyWeekday(prevTs)] += activePart;
            loginDates.add(formatDateYMD(prevTs));

            if (currentTag === "[Home Hideout]" && currentZone) {
              incMap(homeHideoutTime, currentZone, activePart);
              if (activePart <= HIDEOUT_CAP_SEC) {
                hideoutPitstops.push(activePart);
              }
            } else if (currentTag === "[Other Hideout]") {
              outboundSec += activePart;
            }
          }
        }
      }

      if (etype === "SESSION_START") {
        if (!inSession) {
          inSession = true;
          sessionStartDt = ts;
          sessionChars.clear();
          activeVisitors.clear();
          activeCoop.clear();
        }
      } else if (etype === "SESSION_END") {
        if (
          lastDeathDt !== null &&
          (ts.getTime() - lastDeathDt.getTime()) / 1000.0 <= RAGE_QUIT_SEC
        ) {
          if (matches(lastDeathChar, currentConf)) {
            rageQuits.push({
              ts: ev.ts,
              char: lastDeathChar,
              zone: lastDeathZone,
              seconds_after_death: round1(
                (ts.getTime() - lastDeathDt.getTime()) / 1000.0
              ),
              reason: ev.reason || "Session Ended",
            });
          }
        }

        if (inSession && sessionStartDt !== null) {
          const dur = (ts.getTime() - sessionStartDt.getTime()) / 1000.0;
          const topEntries = mostCommonEntries(sessionChars, 1);
          const topC = topEntries.length > 0 ? topEntries[0][0] : currentChar;
          if (dur >= 60 && (targetChar === null || sessionChars.has(targetChar))) {
            bingeSessions.push({
              start: formatTsStr(sessionStartDt),
              end: ev.ts,
              duration_sec: round1(dur),
              duration_fmt: fmtDuration(dur),
              primary_char: topC,
            });
          }
        }
        inSession = false;
        sessionStartDt = null;
        activeInstanceKey = null;
        activeVisitors.clear();
        activeCoop.clear();
      } else if (etype === "ZONE_ENTER") {
        if (!inSession) {
          inSession = true;
          sessionStartDt = ts;
        }

        if (hasOwned(cName)) {
          currentChar = cName;
          currentConf = conf;
          incMap(sessionChars, cName, 1);
        }

        const newZone = ev.zone || null;
        const newTag = normalizeZoneTag(newZone, ev.zone_tag || null);
        const newSeed = String(ev.seed || "1");
        const newMech = classifyMechanic(ev);
        const newInstKey = `${currentChar}\0${newZone}\0${newSeed}`;

        if (activeInstanceKey && instances.has(activeInstanceKey)) {
          if (newInstKey !== activeInstanceKey) {
            instances.get(activeInstanceKey).exited_cleanly = true;
          }
        }

        if (COMBAT_TAGS.has(newTag) && currentChar) {
          if (
            instances.has(newInstKey) &&
            lastCombatInstanceKey === newInstKey &&
            DOWNTIME_TAGS.has(currentTag) &&
            matches(currentChar, currentConf)
          ) {
            emergencyPortals += 1;
            instances.get(newInstKey).portals += 1;
          }

          if (!instances.has(newInstKey)) {
            instances.set(newInstKey, {
              char: currentChar,
              zone: newZone,
              zone_tag: newTag,
              area_level: ev.area_level !== undefined ? ev.area_level : null,
              seed: newSeed,
              mechanic: newMech,
              first_ts: ev.ts,
              entries: 0,
              active_sec: 0.0,
              deaths: 0,
              disconnects: 0,
              portals: 0,
              exited_cleanly: false,
              confidence: currentConf,
            });
            instanceOrder.push(newInstKey);
          }

          instances.get(newInstKey).entries += 1;
          activeInstanceKey = newInstKey;
          lastCombatInstanceKey = newInstKey;

          if (matches(currentChar, currentConf)) {
            const stage = classifyCampaignStage(newZone || "", newTag || "");
            if (!(stage in firstActTs)) {
              firstActTs[stage] = ev.ts;
            }
            if (newTag === "[Endgame Map]" && firstEndgameTs === null) {
              firstEndgameTs = ev.ts;
            }
          }
        } else {
          activeInstanceKey = null;
          if (matches(currentChar, currentConf)) {
            if (newTag === "[Home Hideout]" && newZone) {
              incMap(homeHideoutVisits, newZone, 1);
            } else if (newTag === "[Other Hideout]") {
              outboundVisits += 1;
              tradeEventsCount += 1;
            }
          }
        }

        currentZone = newZone;
        currentTag = newTag;
        recentCombatDialogue.length = 0;
        activeVisitors.clear();
        activeCoop.clear();
      } else if (etype === "LEVEL_UP") {
        if (matches(cName, conf)) {
          levelUps.push({
            ts: ev.ts,
            char: cName,
            class: ev.char_class || null,
            level: ev.level,
            zone: ev.zone || null,
          });
        }
      } else if (etype === "RESPEC") {
        if (matches(cName, conf)) {
          const rid = ev.respec_id || "";
          const rname = ev.respec_name || rid;
          if (rid.includes("Ascendancy")) {
            respecAscendancy += 1;
          } else {
            respecRegular += 1;
          }
          incMap(respecNodes, rname, 1);
        }
      } else if (etype === "NPC_DIALOGUE") {
        if (ev.is_combat_zone && matches(cName, conf)) {
          recentCombatDialogue.push({
            ts: ev.ts,
            speaker: ev.speaker || null,
            line: ev.line || null,
          });
          if (recentCombatDialogue.length > 5) {
            recentCombatDialogue.shift();
          }
        }
      } else if (etype === "DEATH") {
        lastDeathDt = ts;
        lastDeathChar = cName;
        lastDeathZone = ev.zone || null;
        if (activeInstanceKey && instances.has(activeInstanceKey)) {
          instances.get(activeInstanceKey).deaths += 1;
        }

        if (matches(cName, conf)) {
          combatStreakSec = 0.0;
          deathsByHour[ts.getUTCHours()] += 1;
          if (
            sessionStartDt &&
            (ts.getTime() - sessionStartDt.getTime()) / 1000.0 >= 7200
          ) {
            deathsLateSession += 1;
          }
          deaths.push({
            ts: ev.ts,
            char: cName,
            zone: ev.zone || null,
            zone_tag: normalizeZoneTag(ev.zone || null, ev.zone_tag || null),
            preceding_dialogue: recentCombatDialogue.slice(),
          });
        }
      } else if (etype === "DISCONNECT") {
        if (activeInstanceKey && instances.has(activeInstanceKey)) {
          instances.get(activeInstanceKey).disconnects += 1;
        }
        if (matches(cName || currentChar, conf || currentConf)) {
          disconnects += 1;
        }
      } else if (etype === "AREA_JOIN" && scope === "account") {
        const visitor = extractPlayerFromEvent(ev);
        if (matches(currentChar, currentConf)) {
          if (currentTag === "[Home Hideout]") {
            incMap(inboundVisitors, visitor, 1);
            inboundPeakHours[ts.getUTCHours()] += 1;
            activeVisitors.set(visitor, ts);
            tradeEventsCount += 1;
          } else if (COMBAT_TAGS.has(currentTag)) {
            incMap(coopPartners, visitor, 1);
            activeCoop.set(visitor, ts);
          }
        }
      } else if (etype === "AREA_LEFT" && scope === "account") {
        const visitor = extractPlayerFromEvent(ev);
        if (activeVisitors.has(visitor)) {
          const joinTs = activeVisitors.get(visitor);
          activeVisitors.delete(visitor);
          const dur = Math.max(0.0, (ts.getTime() - joinTs.getTime()) / 1000.0);
          if (dur <= HIDEOUT_CAP_SEC) {
            inboundBrowseDurations.push(dur);
          }
        }
        if (activeCoop.has(visitor)) {
          activeCoop.delete(visitor);
        }
      } else if (
        etype === "CHECKPOINT_PLAYED" ||
        etype === "CHECKPOINT_DEATHS" ||
        etype === "CHECKPOINT_PASSIVES"
      ) {
        if (matches(cName || currentChar, conf || currentConf)) {
          const val = extractCheckpointValue(ev);
          const entry = {
            ts: ev.ts,
            char: cName || currentChar,
            value: val,
          };
          if (etype === "CHECKPOINT_PLAYED") checkpoints.played.push(entry);
          else if (etype === "CHECKPOINT_DEATHS") checkpoints.deaths.push(entry);
          else if (etype === "CHECKPOINT_PASSIVES")
            checkpoints.passives.push(entry);
        }
      }

      prevTs = ts;
    }

    const resolvedInstances = [];
    const voidMaps = [];
    for (const key of instanceOrder) {
      const inst = instances.get(key);
      if (!matches(inst.char, inst.confidence)) continue;

      let outcome;
      if (inst.disconnects > 0 && !inst.exited_cleanly) {
        outcome = "lost_to_void";
        if (inst.zone_tag === "[Endgame Map]") {
          voidMaps.push({
            ts: inst.first_ts,
            char: inst.char,
            zone: inst.zone,
            seed: inst.seed,
            area_level: inst.area_level,
          });
        }
      } else if (inst.deaths === 0) {
        outcome = "clean";
      } else if (inst.entries > 1 && inst.exited_cleanly) {
        outcome = "survived_with_death";
      } else {
        outcome = "abandoned";
      }

      resolvedInstances.push({ ...inst, outcome });
    }

    let maxLvl = 1;
    if (targetChar) {
      maxLvl = ownedChars[targetChar].max_level;
    } else {
      const charVals = Object.values(ownedChars);
      if (charVals.length > 0) {
        maxLvl = Math.max(...charVals.map((c) => c.max_level));
      }
    }

    bingeSessions.sort((a, b) => b.duration_sec - a.duration_sec);

    return {
      target_char: targetChar,
      verified_only: verifiedOnly,
      max_level: maxLvl,
      active_combat_sec: activeCombatSec,
      hideout_town_sec: hideoutTownSec,
      afk_idle_sec: afkIdleSec,
      binge_sessions: bingeSessions,
      login_dates: Array.from(loginDates).sort(),
      hourly_active_sec: hourlyActiveSec,
      weekday_active_sec: weekdayActiveSec,
      disconnects,
      rage_quits: rageQuits,
      void_maps: voidMaps,
      checkpoints,
      resolved_instances: resolvedInstances,
      emergency_portals: emergencyPortals,
      level_ups: levelUps,
      act_active_sec: actActiveSec,
      first_act_ts: firstActTs,
      first_endgame_ts: firstEndgameTs,
      respec_regular: respecRegular,
      respec_ascendancy: respecAscendancy,
      respec_nodes: respecNodes,
      deaths,
      longest_deathless_sec: longestDeathlessSec,
      deaths_by_hour: deathsByHour,
      deaths_late_session: deathsLateSession,
      home_hideout_visits: homeHideoutVisits,
      home_hideout_time: homeHideoutTime,
      hideout_pitstops: hideoutPitstops,
      outbound_visits: outboundVisits,
      outbound_sec: outboundSec,
      inbound_visitors: inboundVisitors,
      inbound_browse_durations: inboundBrowseDurations,
      inbound_peak_hours: inboundPeakHours,
      coop_partners: coopPartners,
      coop_shared_sec: coopSharedSec,
      trade_events_count: tradeEventsCount,
    };
  }

  ns.reportShared = {
    ACT_ORDER,
    parseTs,
    formatNowTs,
    round1,
    round2,
    round3,
    fmtHours,
    fmtDuration,
    mostCommonEntries,
    detectOwnedCharacters,
    buildTimelineState,
  };
})(window);


