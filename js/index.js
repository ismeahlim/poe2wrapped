(function (ns) {
  const { $, num } = ns;

  ns.state = {
    report: null,
    eventsPayload: null,
    mode: "all",
    charKey: "__account__",
    activeTab: "tab1",
    isProcessing: false,
    explorer: { type: "", tag: "", conf: "", q: "", page: 1, pageSize: 50 },
  };

  ns.tabs = ns.tabs || {};

  // Auto-fetch if served over HTTP
  window.addEventListener("DOMContentLoaded", async () => {
    setupFileLoader();
    setupExportButtons();

    // 1. Check for encrypted ./sample.json via #s={key} or ?s={key}
    if (ns.decryptSample && typeof ns.decryptSample.tryLoadEncryptedSample === "function") {
      const sampleReport = await ns.decryptSample.tryLoadEncryptedSample(
        (stage, detail, pct) => setProgressUI(true, stage, detail, pct)
      );
      setProgressUI(false);

      if (sampleReport) {
        initReport(sampleReport, null);
        return;
      }
    }

    // 2. Fallback to local ./sample.json over HTTP, otherwise show dropzone
    try {
      const res = await fetch("./sample.json");
      if (res.ok) {
        const data = await res.json();
        initReport(data, null);
      }
    } catch (_) {
      // Dropzone remains visible
    }
  });


  function setupFileLoader() {
    const dropzone = $("dropzone");
    const fileInput = $("fileInput");

    $("pickFileBtn").onclick = (e) => {
      e.stopPropagation();
      if (!ns.state.isProcessing) fileInput.click();
    };

    dropzone.onclick = () => {
      if (!ns.state.isProcessing) fileInput.click();
    };

    $("reloadBtn").onclick = () => {
      if (!ns.state.isProcessing) fileInput.click();
    };

    fileInput.onchange = (e) => {
      if (e.target.files?.[0]) {
        handleUploadedFile(e.target.files[0]);
        fileInput.value = "";
      }
    };

    dropzone.ondragover = (e) => {
      e.preventDefault();
      if (!ns.state.isProcessing) dropzone.classList.add("dragover");
    };

    dropzone.ondragleave = () => dropzone.classList.remove("dragover");

    dropzone.ondrop = (e) => {
      e.preventDefault();
      dropzone.classList.remove("dragover");
      if (!ns.state.isProcessing && e.dataTransfer.files?.[0]) {
        handleUploadedFile(e.dataTransfer.files[0]);
      }
    };
  }

  function setupExportButtons() {
    $("downloadReportBtn").onclick = () => {
      if (!ns.state.report) return;
      triggerJsonDownload(ns.state.report, "poe2_wrapped_report.json");
    };

    $("downloadEventsBtn").onclick = () => {
      if (!ns.state.eventsPayload) return;
      triggerJsonDownload(ns.state.eventsPayload, "poe2_events.json");
    };
  }

  function triggerJsonDownload(obj, filename) {
    const jsonStr = JSON.stringify(obj, null, 2);
    const blob = new Blob([jsonStr], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function setProgressUI(active, stageText = "", detailText = "", percent = 0) {
    ns.state.isProcessing = active;
    const dropzone = $("dropzone");
    const idleBox = $("dropzoneIdle");
    const progBox = $("dropzoneProgress");

    if (active) {
      dropzone.classList.remove("hidden");
      dropzone.classList.add("processing");
      $("dashboard").classList.add("hidden");
      idleBox.classList.add("hidden");
      progBox.classList.remove("hidden");

      $("progressStage").textContent = stageText;
      $("progressDetail").textContent = detailText;
      $("progressFill").style.width = `${percent}%`;
      $("progressPct").textContent = `${percent}%`;
    } else {
      dropzone.classList.remove("processing");
      idleBox.classList.remove("hidden");
      progBox.classList.add("hidden");
    }
  }

  async function handleUploadedFile(file) {
    const nameLower = (file.name || "").toLowerCase();
    const isJson =
      nameLower.endsWith(".json") || file.type === "application/json";

    try {
      if (!isJson) {
        // Treat as raw Client.txt log -> Stage 1 + Stage 2
        if (
          typeof ns.parseClientLogFile !== "function" ||
          typeof ns.buildWrappedReport !== "function"
        ) {
          throw new Error(
            "Client-side parser scripts are not loaded. Ensure parser-rules.js, parser-client-log.js, report-shared.js, and report-builders.js are included."
          );
        }

        const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
        setProgressUI(
          true,
          "Stage 1 of 2 — Parsing Client.txt Log",
          `Reading ${file.name} (${sizeMb} MB)...`,
          0
        );

        const eventsPayload = await ns.parseClientLogFile(file, {
          onProgress: ({ percent, eventCount }) => {
            // Map Stage 1 progress to 0% -> 65%
            const scaledPct = Math.round(percent * 0.65);
            setProgressUI(
              true,
              "Stage 1 of 2 — Parsing Client.txt Log",
              `Extracted ${num(eventCount)} events from ${file.name} (${sizeMb} MB)`,
              scaledPct
            );
          },
        });

        setProgressUI(
          true,
          "Stage 2 of 2 — Building League Wrapped Report",
          `Analyzing ${num(eventsPayload.total_events)} events...`,
          68
        );

        const reportData = await ns.buildWrappedReport(eventsPayload, {
          onProgress: ({ stage, percent }) => {
            // Map Stage 2 progress to 68% -> 100%
            const scaledPct = 68 + Math.round(percent * 0.32);
            setProgressUI(
              true,
              "Stage 2 of 2 — Building League Wrapped Report",
              stage,
              scaledPct
            );
          },
        });

        setProgressUI(false);
        initReport(reportData, eventsPayload);
      } else {
        // JSON file -> detect Stage 1 (poe2_events.json) vs Stage 2 (poe2_wrapped_report.json)
        setProgressUI(
          true,
          "Reading JSON File",
          `Loading ${file.name}...`,
          25
        );

        const text = await file.text();
        const parsed = JSON.parse(text);

        if (parsed && parsed.modes && parsed.report_schema_version) {
          // Already a Stage 2 report
          setProgressUI(false);
          initReport(parsed, null);
        } else if (
          Array.isArray(parsed) ||
          (parsed && Array.isArray(parsed.events))
        ) {
          // Stage 1 poe2_events.json -> run Stage 2 builder
          if (typeof ns.buildWrappedReport !== "function") {
            throw new Error("report-builders.js is not loaded.");
          }

          const totalEv = Array.isArray(parsed)
            ? parsed.length
            : parsed.events.length;
          setProgressUI(
            true,
            "Building League Wrapped Report",
            `Processing ${num(totalEv)} events from ${file.name}...`,
            30
          );

          const reportData = await ns.buildWrappedReport(parsed, {
            onProgress: ({ stage, percent }) => {
              const scaledPct = 30 + Math.round(percent * 0.7);
              setProgressUI(
                true,
                "Building League Wrapped Report",
                stage,
                scaledPct
              );
            },
          });

          setProgressUI(false);
          initReport(reportData, Array.isArray(parsed) ? null : parsed);
        } else {
          throw new Error(
            "Unrecognized JSON structure. Expected poe2_wrapped_report.json or poe2_events.json."
          );
        }
      }
    } catch (err) {
      setProgressUI(false);
      if (ns.state.report) {
        $("dropzone").classList.add("hidden");
        $("dashboard").classList.remove("hidden");
      }
      alert("Error processing file: " + err.message);
    }
  }

  function initReport(data, eventsPayload = null) {
    ns.state.report = data;
    ns.state.eventsPayload = eventsPayload;
    ns.state.charKey = "__account__";
    ns.state.explorer.page = 1;

    $("dropzone").classList.add("hidden");
    $("globalControls").classList.remove("hidden");
    $("dashboard").classList.remove("hidden");

    const evBtn = $("downloadEventsBtn");
    if (eventsPayload) {
      evBtn.classList.remove("hidden");
    } else {
      evBtn.classList.add("hidden");
    }

    $("reportMeta").textContent =
      `Schema v${data.report_schema_version || "2.0"} • ` +
      `${num(data.source_total_events)} events • ` +
      `Generated ${data.generated_at || ""}`;

    // Populate Character Dropdown
    const sel = $("charSelect");
    sel.innerHTML = `<option value="__account__">Account-Wide (All Characters)</option>`;
    const chars = Object.values(data.owned_characters || {}).sort(
      (a, b) => (b.max_level || 0) - (a.max_level || 0)
    );
    chars.forEach((c) => {
      const opt = document.createElement("option");
      opt.value = c.char_name;
      opt.textContent = `${c.char_name} — Lv.${c.max_level || "?"} ${
        c.latest_class || c.base_class || ""
      }`;
      sel.appendChild(opt);
    });

    sel.onchange = () => {
      ns.state.charKey = sel.value;
      ns.render();
    };

    // Confidence Mode Toggle
    $("modeToggle")
      .querySelectorAll("button")
      .forEach((btn) => {
        btn.onclick = () => {
          $("modeToggle")
            .querySelectorAll("button")
            .forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          ns.state.mode = btn.dataset.mode;
          ns.render();
        };
      });

    // Tab Navigation
    $("tabsNav")
      .querySelectorAll(".tab-btn")
      .forEach((btn) => {
        btn.onclick = () => {
          $("tabsNav")
            .querySelectorAll(".tab-btn")
            .forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          ns.state.activeTab = btn.dataset.tab;
          ns.render();
        };
      });

    ns.render();
  }

  ns.getScopeData = function () {
    const modeObj =
      ns.state.report?.modes?.[ns.state.mode] || ns.state.report?.modes?.all || {};
    if (ns.state.charKey === "__account__") {
      return {
        scope: modeObj.account || {},
        leaderboard: modeObj.roster_leaderboard || [],
      };
    }
    return {
      scope: modeObj.characters?.[ns.state.charKey] || {},
      leaderboard: modeObj.roster_leaderboard || [],
    };
  };

  ns.render = function () {
    if (!ns.state.report) return;
    const container = $("tabContent");
    const renderer = ns.tabs[ns.state.activeTab];

    if (typeof renderer === "function") {
      renderer(container, ns.getScopeData());
    } else {
      container.innerHTML = `<div class="card row-meta">Tab module <code>${ns.state.activeTab}</code> not loaded yet.</div>`;
    }
  };
})(window.PoE2Wrapped);

