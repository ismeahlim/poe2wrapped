/**
 * PoE2 Wrapped — Stage 1 Client.txt Stream Parser & Character Attribution
 * Port of `01-1-to-event-json.py`
 * Requires `js/parser-rules.js` to be loaded first.
 */
(function (root) {
  "use strict";

  const ns = (root.PoE2Wrapped = root.PoE2Wrapped || {});

  const ACCOUNT_ONLY_EVENTS = new Set([
    "SESSION_START",
    "SESSION_END",
    "AREA_JOIN",
    "AREA_LEFT",
  ]);

  const TIMESTAMP_PREFIX_RE = /^(\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2})/;

  // ==========================================
  // FAST SYNCHRONOUS UTF-8 SHA-1 (8-CHAR HEX)
  // ==========================================
  const _sha1Words = new Int32Array(80);
  const _textEncoder = new TextEncoder();

  function sha1Hex8(str) {
    const bytes = _textEncoder.encode(str);
    const bitLen = bytes.length * 8;
    const totalWords = (((bytes.length + 8) >> 6) + 1) * 16;
    const blocks = new Int32Array(totalWords);

    for (let i = 0; i < bytes.length; i++) {
      blocks[i >> 2] |= bytes[i] << (24 - (i & 3) * 8);
    }
    blocks[bytes.length >> 2] |= 0x80 << (24 - (bytes.length & 3) * 8);
    blocks[totalWords - 1] = bitLen;

    let h0 = 0x67452301;
    let h1 = 0xefcdab89;
    let h2 = 0x98badcfe;
    let h3 = 0x10325476;
    let h4 = 0xc3d2e1f0;

    for (let i = 0; i < totalWords; i += 16) {
      for (let t = 0; t < 16; t++) _sha1Words[t] = blocks[i + t];
      for (let t = 16; t < 80; t++) {
        const n =
          _sha1Words[t - 3] ^
          _sha1Words[t - 8] ^
          _sha1Words[t - 14] ^
          _sha1Words[t - 16];
        _sha1Words[t] = (n << 1) | (n >>> 31);
      }

      let a = h0,
        b = h1,
        c = h2,
        d = h3,
        e = h4;

      for (let t = 0; t < 80; t++) {
        let f, k;
        if (t < 20) {
          f = (b & c) | (~b & d);
          k = 0x5a827999;
        } else if (t < 40) {
          f = b ^ c ^ d;
          k = 0x6ed9eba1;
        } else if (t < 60) {
          f = (b & c) | (b & d) | (c & d);
          k = 0x8f1bbcdc;
        } else {
          f = b ^ c ^ d;
          k = 0xca62c1d6;
        }
        const temp = (((a << 5) | (a >>> 27)) + f + e + k + _sha1Words[t]) | 0;
        e = d;
        d = c;
        c = (b << 30) | (b >>> 2);
        b = a;
        a = temp;
      }

      h0 = (h0 + a) | 0;
      h1 = (h1 + b) | 0;
      h2 = (h2 + c) | 0;
      h3 = (h3 + d) | 0;
      h4 = (h4 + e) | 0;
    }

    return (h0 >>> 0).toString(16).padStart(8, "0");
  }

  function makeEventId(tsStr, eventType, detail) {
    const shortHash = sha1Hex8(`${tsStr}|${eventType}|${detail}`);
    const compactTs = tsStr.replace(/\//g, "").replace(/ /g, "_").replace(/:/g, "");
    return `${compactTs}_${eventType}_${shortHash}`;
  }

  // ==========================================
  // DATE & FORMAT HELPERS
  // ==========================================
  function parseTsMs(tsStr) {
    // tsStr format: "YYYY/MM/DD HH:MM:SS"
    const y = Number(tsStr.slice(0, 4));
    const mo = Number(tsStr.slice(5, 7)) - 1;
    const d = Number(tsStr.slice(8, 10));
    const h = Number(tsStr.slice(11, 13));
    const mi = Number(tsStr.slice(14, 16));
    const s = Number(tsStr.slice(17, 19));
    return Date.UTC(y, mo, d, h, mi, s);
  }

  function formatNowTs() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return (
      `${now.getFullYear()}/${pad(now.getMonth() + 1)}/${pad(now.getDate())} ` +
      `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
    );
  }

  function appendEvent(events, seenIds, tsStr, rawEvent) {
    const evType = rawEvent.type;
    const detail = rawEvent.detail;
    const evId = makeEventId(tsStr, evType, detail);
    if (seenIds.has(evId)) return;
    seenIds.add(evId);

    const eventObj = {
      id: evId,
      ts: tsStr,
      type: evType,
      char: rawEvent.char !== undefined ? rawEvent.char : null,
      detail: detail,
    };

    for (const [k, v] of Object.entries(rawEvent)) {
      if (!(k in eventObj) && v !== null && v !== undefined) {
        eventObj[k] = v;
      }
    }

    events.push(eventObj);
  }

  // ==========================================
  // TWO-WAY CHARACTER OWNERSHIP ATTRIBUTION
  // ==========================================
  function assignCharacterOwnership(events, charDisplayMap) {
    for (const ev of events) {
      if (ev.char && Object.prototype.hasOwnProperty.call(charDisplayMap, ev.char)) {
        ev.char = charDisplayMap[ev.char];
      }
    }

    // Pre-scan full timeline to know every character's max level across the entire log
    const globalCharMaxLevel = new Map();
    for (const ev of events) {
      const c = ev.char;
      if (c && !ACCOUNT_ONLY_EVENTS.has(ev.type)) {
        const prevMax = globalCharMaxLevel.get(c) || 0;
        if (ev.type === "LEVEL_UP" && ev.level) {
          globalCharMaxLevel.set(c, Math.max(prevMax, ev.level));
        } else if (ev.area_level) {
          globalCharMaxLevel.set(c, Math.max(prevMax, ev.area_level));
        }
      }
    }

    // Slice events into continuous [Login -> Logout] windows
    // Also start a new window whenever entering G1_1 (Lvl 1) = brand-new character created
    const windows = [];
    let currentWindow = [];
    for (const ev of events) {
      if (
        ev.type === "ZONE_ENTER" &&
        ev.zone === "G1_1" &&
        ev.area_level === 1 &&
        currentWindow.length > 0
      ) {
        windows.push(currentWindow);
        currentWindow = [];
      }

      currentWindow.push(ev);
      if (ev.type === "SESSION_END" || ev.type === "DISCONNECT") {
        windows.push(currentWindow);
        currentWindow = [];
      }
    }
    if (currentWindow.length > 0) {
      windows.push(currentWindow);
    }

    const windowMeta = windows.map((w) => {
      const explicitChars = [];
      let maxArea = 0;
      let hasCombat = false;
      let hasHideout = false;

      for (const ev of w) {
        if (ev.char && !ACCOUNT_ONLY_EVENTS.has(ev.type)) {
          if (
            explicitChars.length === 0 ||
            explicitChars[explicitChars.length - 1] !== ev.char
          ) {
            explicitChars.push(ev.char);
          }
        }
        if (ev.area_level) {
          maxArea = Math.max(maxArea, ev.area_level);
        }
        const zTag = ev.zone_tag;
        if (
          zTag === "[Endgame Map]" ||
          zTag === "[Campaign / Instance]" ||
          zTag === "[League Instance]"
        ) {
          hasCombat = true;
        } else if (zTag === "[Home Hideout]" || zTag === "[Other Hideout]") {
          hasHideout = true;
        }
      }

      return {
        events: w,
        explicitChars,
        maxArea,
        hasCombat,
        hasHideout,
        resolvedStartChar: explicitChars.length > 0 ? explicitChars[0] : null,
        resolvedEndChar:
          explicitChars.length > 0 ? explicitChars[explicitChars.length - 1] : null,
        prevChar: null,
        nextChar: null,
      };
    });

    // Pass 1: Stamp windows that have explicit LEVEL_UP or DEATH anchors
    for (const meta of windowMeta) {
      if (meta.explicitChars.length > 0) {
        let activeChar = meta.explicitChars[0];
        for (const ev of meta.events) {
          if (ACCOUNT_ONLY_EVENTS.has(ev.type)) {
            ev.scope = "account";
            ev.char_confidence = "account";
            continue;
          }
          if (ev.char) {
            activeChar = ev.char;
          } else {
            ev.char = activeChar;
          }
          ev.scope = "character";
          ev.char_confidence = "verified";
        }
      }
    }

    // Forward & backward neighbor pointers for mystery windows
    let lastChar = null;
    for (const meta of windowMeta) {
      meta.prevChar = lastChar;
      if (meta.resolvedEndChar) {
        lastChar = meta.resolvedEndChar;
      }
    }

    let nextChar = null;
    for (let i = windowMeta.length - 1; i >= 0; i--) {
      const meta = windowMeta[i];
      meta.nextChar = nextChar;
      if (meta.resolvedStartChar) {
        nextChar = meta.resolvedStartChar;
      }
    }

    // Pass 2: Infer mystery windows via area level matching + two-way continuity
    for (const meta of windowMeta) {
      if (meta.explicitChars.length > 0) continue;

      const { maxArea, prevChar, nextChar: nxtChar } = meta;
      const neighborChar = prevChar || nxtChar;
      let inferredChar = null;
      let confidence = "inferred";

      // Case A: Hideout-only window with no combat zones
      if (!meta.hasCombat && meta.hasHideout && neighborChar) {
        inferredChar = neighborChar;
        confidence = "inferred_hideout";
      }
      // Case B: Combat/Map window without level-up or death -> match area_level to roster
      else if (maxArea > 0 && globalCharMaxLevel.size > 0) {
        if (
          prevChar &&
          Math.abs((globalCharMaxLevel.get(prevChar) || 0) - maxArea) <= 15
        ) {
          inferredChar = prevChar;
        } else if (
          nxtChar &&
          Math.abs((globalCharMaxLevel.get(nxtChar) || 0) - maxArea) <= 15
        ) {
          inferredChar = nxtChar;
        } else {
          let bestChar = null;
          let bestLvl = -1;
          for (const [c, lvl] of globalCharMaxLevel.entries()) {
            if (lvl > bestLvl) {
              bestLvl = lvl;
              bestChar = c;
            }
          }
          if (maxArea >= 65 && Math.abs(bestLvl - maxArea) <= 15) {
            inferredChar = bestChar;
          } else if (neighborChar) {
            inferredChar = neighborChar;
          }
        }
      }
      // Case C: Fallback to adjacent active character on single client
      else if (neighborChar) {
        inferredChar = neighborChar;
        confidence = "inferred_hideout";
      }

      for (const ev of meta.events) {
        if (ACCOUNT_ONLY_EVENTS.has(ev.type)) {
          ev.scope = "account";
          ev.char_confidence = "account";
          continue;
        }
        if (inferredChar) {
          ev.char = inferredChar;
          ev.scope = "character";
          ev.char_confidence = confidence;
        } else {
          ev.scope = "unassigned";
          ev.char_confidence = "unassigned";
        }
      }
    }
  }

  // ==========================================
  // STREAMING CLIENT.TXT PARSER
  // ==========================================
  async function parseClientLogFile(file, options = {}) {
    const rules = ns.parserRules;
    if (!rules) {
      throw new Error(
        "PoE2Wrapped.parserRules is not loaded. Include js/parser-rules.js first."
      );
    }

    const onProgress =
      typeof options.onProgress === "function" ? options.onProgress : null;
    const totalBytes = file.size || 0;

    const events = [];
    const seenIds = new Set();
    let lastTsMs = null;
    let lastTsStr = null;
    let sessionActive = false;
    let currentZone = "Login / Character Select";
    let currentZoneTag = "[System]";
    const charDisplayMap = Object.create(null);

    function processLine(rawLine) {
      const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
      if (!line) return;

      if (rules.LOG_OPENING_RE.test(line)) {
        const tsMatch = TIMESTAMP_PREFIX_RE.exec(line);
        if (tsMatch) {
          const tsStr = tsMatch[1];
          if (sessionActive && lastTsStr !== null) {
            appendEvent(events, seenIds, lastTsStr, {
              type: "SESSION_END",
              detail: "[Client Closed]",
              reason: "Client Closed",
            });
          }
          appendEvent(events, seenIds, tsStr, {
            type: "SESSION_START",
            detail: "[Client Launched]",
            reason: "Client Launched",
          });
          lastTsStr = tsStr;
          lastTsMs = parseTsMs(tsStr);
          sessionActive = true;
          currentZone = "Login / Character Select";
          currentZoneTag = "[System]";
        }
        return;
      }

      const match = rules.LOG_LINE_RE.exec(line);
      if (!match) return;

      const tsStr = match[1];
      const msg = match[2];
      const tsMs = parseTsMs(tsStr);

      if (lastTsMs !== null) {
        if ((tsMs - lastTsMs) / 1000 > rules.SESSION_GAP_SECONDS) {
          if (sessionActive) {
            appendEvent(events, seenIds, lastTsStr, {
              type: "SESSION_END",
              detail: "[Inactivity Gap]",
              reason: "Inactivity Gap",
            });
          }
          appendEvent(events, seenIds, tsStr, {
            type: "SESSION_START",
            detail: "[Session Resumed]",
            reason: "Session Resumed",
          });
          sessionActive = true;
        }
      } else if (!sessionActive) {
        appendEvent(events, seenIds, tsStr, {
          type: "SESSION_START",
          detail: "[Initial Log Entry]",
          reason: "Initial Log Entry",
        });
        sessionActive = true;
      }

      lastTsMs = tsMs;
      lastTsStr = tsStr;

      const rawEvent = rules.parseLine(msg, currentZone, currentZoneTag);
      if (rawEvent) {
        if (rawEvent.type === "ZONE_ENTER") {
          currentZone = rawEvent.zone;
          currentZoneTag = rawEvent.zone_tag;
        } else if (rawEvent.type === "LEVEL_UP") {
          charDisplayMap[rawEvent.char_name] = rawEvent.char;
        }
        appendEvent(events, seenIds, tsStr, rawEvent);
      }
    }

    // Stream file in chunks so 50MB-100MB+ Client.txt never blocks UI
    let bytesRead = 0;
    let leftover = "";
    const decoder = new TextDecoder("utf-8");

    if (typeof file.stream === "function") {
      const reader = file.stream().getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        bytesRead += value.byteLength;
        const text = leftover + decoder.decode(value, { stream: true });
        const lines = text.split("\n");
        leftover = lines.pop() || "";

        for (let i = 0; i < lines.length; i++) {
          processLine(lines[i]);
        }

        if (onProgress) {
          onProgress({
            bytesRead,
            totalBytes,
            percent:
              totalBytes > 0
                ? Math.min(99, Math.round((bytesRead / totalBytes) * 100))
                : 50,
            eventCount: events.length,
          });
        }
        // Yield briefly to keep UI responsive
        await new Promise((r) => setTimeout(r, 0));
      }
    } else {
      // Fallback for older browsers without Blob.stream()
      const CHUNK_SIZE = 2 * 1024 * 1024; // 2MB
      while (bytesRead < totalBytes) {
        const slice = file.slice(bytesRead, bytesRead + CHUNK_SIZE);
        const buf = await slice.arrayBuffer();
        bytesRead += buf.byteLength;

        const text =
          leftover + decoder.decode(buf, { stream: bytesRead < totalBytes });
        const lines = text.split("\n");
        leftover = lines.pop() || "";

        for (let i = 0; i < lines.length; i++) {
          processLine(lines[i]);
        }

        if (onProgress) {
          onProgress({
            bytesRead,
            totalBytes,
            percent:
              totalBytes > 0
                ? Math.min(99, Math.round((bytesRead / totalBytes) * 100))
                : 50,
            eventCount: events.length,
          });
        }
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    // Flush trailing decoder buffer & last line
    leftover += decoder.decode();
    if (leftover) {
      processLine(leftover);
    }

    if (sessionActive && lastTsStr !== null) {
      appendEvent(events, seenIds, lastTsStr, {
        type: "SESSION_END",
        detail: "[End of Log File]",
        reason: "End of Log File",
      });
    }

    assignCharacterOwnership(events, charDisplayMap);

    if (onProgress) {
      onProgress({
        bytesRead: totalBytes,
        totalBytes,
        percent: 100,
        eventCount: events.length,
      });
    }

    return {
      schema_version: "1.2",
      exported_at: formatNowTs(),
      total_events: events.length,
      events,
    };
  }

  ns.parseClientLogFile = parseClientLogFile;
})(window);

