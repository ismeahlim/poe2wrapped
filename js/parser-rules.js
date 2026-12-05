/**
 * PoE2 Wrapped — Stage 1 Client.txt Regex & Classification Rules
 * Port of `_client_rules.py`
 */
(function (root) {
  "use strict";

  const ns = (root.PoE2Wrapped = root.PoE2Wrapped || {});

  // ==========================================
  // SESSION & NOISE CONFIGURATION
  // ==========================================
  const SESSION_GAP_SECONDS = 1800;

  const CHAT_PREFIXES = ["#", "$", "%", "&", "@From", "@To", "From ", "To "];

  const ENGINE_NOISE_SPEAKERS = new Set([
    "queue file to download",
    "tile hash",
    "doodad hash",
    "enumerated adapter",
    "enumerated device for adapter",
    "web root",
    "backup web root",
  ]);

  // ==========================================
  // REGEX PATTERNS (POE2 CLIENT.TXT FORMAT)
  // ==========================================
  const LOG_LINE_RE =
    /^(\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2})\s+\d+\s+[0-9a-fA-F]+\s+\[(?:INFO|DEBUG) Client \d+\]\s+(.*)$/;
  const LOG_OPENING_RE = /\*{3,}\s*LOG FILE OPENING\s*\*{3,}/;

  const ZONE_GEN_RE =
    /^(?::\s*)?Generating level (\d+) area "([^"]+)" with seed (\d+)/;
  const ZONE_ENTER_RE = /^(?::\s*)?You have entered (.+?)\.$/;

  const LEVEL_UP_RE =
    /^(?::\s*)?(.+?)\s+\(([^)]+)\)\s+is now level (\d+)$/;
  const DEATH_RE = /^(?::\s*)?([^\s]+) has been slain\.$/;
  const RESPEC_RE =
    /^(?::\s*)?Successfully unallocated passive skill id:\s*([^,]+),\s*name:\s*(.+)$/;
  const PASSIVE_ALLOC_RE =
    /^(?::\s*)?Successfully allocated passive skill id:/;

  const AREA_JOIN_RE = /^(?::\s*)?([^\s]+) has joined the area\.$/;
  const AREA_LEFT_RE = /^(?::\s*)?([^\s]+) has left the area\.$/;

  const DISCONNECT_RE = /Abnormal disconnect|Disconnected from server/i;
  const PLAYED_RE = /^(?::\s*)?You have played for (.+)\.$/;
  const DEATHS_CMD_RE = /^(?::\s*)?You have died (\d+) times?\.$/;
  const PASSIVES_CMD_RE = /^(?::\s*)?(You have \d+ passive skill points.+)$/;

  const COLON_LINE_RE = /^([A-Za-z0-9\s,'\-_]{2,45}): (.+)$/;

  // ==========================================
  // ZONE & LEAGUE CLASSIFICATION RULES
  // ==========================================
  function classifyZone(zoneId, seed) {
    if (zoneId.startsWith("Map")) {
      return { tag: "[Endgame Map]", mechanic: null };
    }
    if (zoneId.includes("Hideout")) {
      return {
        tag: seed === "1" ? "[Home Hideout]" : "[Other Hideout]",
        mechanic: null,
      };
    }
    if (
      zoneId.includes("Town") ||
      zoneId.includes("Hub") ||
      zoneId.includes("Refuge") ||
      zoneId.includes("Caravan")
    ) {
      return { tag: "[Town Hub]", mechanic: null };
    }

    if (zoneId.includes("Sanctum")) {
      return { tag: "[League Instance]", mechanic: "Trial of the Sekhemas" };
    }
    if (zoneId.includes("IncursionTemple") || zoneId.includes("Ultimatum")) {
      return { tag: "[League Instance]", mechanic: "Trial of Chaos" };
    }
    if (zoneId.includes("Abyss_Depths")) {
      return { tag: "[League Instance]", mechanic: "Abyssal Depths" };
    }
    if (zoneId.includes("Chayula") || zoneId.includes("Breach")) {
      return { tag: "[League Instance]", mechanic: "Breach" };
    }
    if (zoneId.includes("Expedition") || zoneId.includes("Logbook")) {
      return { tag: "[League Instance]", mechanic: "Expedition" };
    }

    return { tag: "[Campaign / Instance]", mechanic: null };
  }

  // ==========================================
  // SINGLE-LINE PARSER
  // ==========================================
  function parseLine(msg, currentZone, currentZoneTag) {
    let m;

    if (DISCONNECT_RE.test(msg)) {
      return {
        type: "DISCONNECT",
        detail: `[Disconnect] in ${currentZone}`,
        zone: currentZone,
        zone_tag: currentZoneTag,
      };
    }

    if ((m = ZONE_GEN_RE.exec(msg))) {
      const lvl = parseInt(m[1], 10);
      const zoneId = m[2];
      const seed = m[3];
      const { tag, mechanic } = classifyZone(zoneId, seed);
      return {
        type: "ZONE_ENTER",
        detail: `${tag} ${zoneId} (Lvl ${lvl}, Seed ${seed})`,
        zone: zoneId,
        zone_tag: tag,
        league_mechanic: mechanic,
        area_level: lvl,
        seed: seed,
      };
    }

    if ((m = ZONE_ENTER_RE.exec(msg))) {
      const zoneName = m[1];
      return {
        type: "ZONE_ENTER",
        detail: `[Entered] ${zoneName}`,
        zone: zoneName,
        zone_tag: "[Entered]",
      };
    }

    if ((m = LEVEL_UP_RE.exec(msg))) {
      const rawName = m[1].trim();
      const charClass = m[2].trim();
      const lvl = parseInt(m[3], 10);
      return {
        type: "LEVEL_UP",
        char: `${rawName} (${charClass})`,
        char_name: rawName,
        char_class: charClass,
        level: lvl,
        detail: `[Level ${lvl}] in ${currentZone}`,
        zone: currentZone,
        zone_tag: currentZoneTag,
      };
    }

    if ((m = DEATH_RE.exec(msg))) {
      const rawName = m[1].trim();
      return {
        type: "DEATH",
        char: rawName,
        char_name: rawName,
        detail: `[Slain] in ${currentZone}`,
        zone: currentZone,
        zone_tag: currentZoneTag,
      };
    }

    if ((m = RESPEC_RE.exec(msg))) {
      const skillId = m[1].trim();
      const skillName = m[2].trim();
      return {
        type: "RESPEC",
        detail: `[Respec] ${skillName} (${skillId})`,
        respec_id: skillId,
        respec_name: skillName,
        zone: currentZone,
      };
    }

    if (PASSIVE_ALLOC_RE.test(msg)) {
      return null;
    }

    if ((m = AREA_JOIN_RE.exec(msg))) {
      const player = m[1];
      return {
        type: "AREA_JOIN",
        detail: `[Area Join] ${player} in ${currentZone}`,
        player: player,
        zone: currentZone,
        zone_tag: currentZoneTag,
      };
    }

    if ((m = AREA_LEFT_RE.exec(msg))) {
      const player = m[1];
      return {
        type: "AREA_LEFT",
        detail: `[Area Left] ${player} in ${currentZone}`,
        player: player,
        zone: currentZone,
        zone_tag: currentZoneTag,
      };
    }

    if ((m = PLAYED_RE.exec(msg))) {
      const durationStr = m[1];
      return {
        type: "CHECKPOINT_PLAYED",
        detail: `[/played] ${durationStr}`,
        duration_text: durationStr,
      };
    }

    if ((m = DEATHS_CMD_RE.exec(msg))) {
      const count = parseInt(m[1], 10);
      return {
        type: "CHECKPOINT_DEATHS",
        detail: `[/deaths] ${count} total deaths`,
        death_count: count,
      };
    }

    if ((m = PASSIVES_CMD_RE.exec(msg))) {
      const pMsg = m[1];
      return {
        type: "CHECKPOINT_PASSIVES",
        detail: `[/passives] ${pMsg}`,
      };
    }

    const startsWithChat = CHAT_PREFIXES.some((p) => msg.startsWith(p));
    if (!msg.startsWith(":") && !startsWithChat) {
      if ((m = COLON_LINE_RE.exec(msg))) {
        const speaker = m[1].trim();
        const dialogue = m[2].trim();
        if (
          ENGINE_NOISE_SPEAKERS.has(speaker.toLowerCase()) ||
          dialogue === "-0-"
        ) {
          return null;
        }
        const isCombat =
          currentZoneTag === "[Endgame Map]" ||
          currentZoneTag === "[Campaign / Instance]" ||
          currentZoneTag === "[League Instance]";

        return {
          type: "NPC_DIALOGUE",
          detail: `[${speaker}] ${dialogue}`,
          speaker: speaker,
          line: dialogue,
          zone: currentZone,
          zone_tag: currentZoneTag,
          is_combat_zone: isCombat,
        };
      }
    }

    return null;
  }

  ns.parserRules = {
    SESSION_GAP_SECONDS,
    LOG_LINE_RE,
    LOG_OPENING_RE,
    classifyZone,
    parseLine,
  };
})(window);
