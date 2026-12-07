import { startTransition, useDeferredValue, useMemo, useState } from "react";
import {
  computeBgpConvergence,
  selectNearestAnycastPop,
  type ConvergenceScenarioMode,
} from "../engine/bgpConvergence";
import { validateRouteOrigin, verifyAsPathAspa } from "../engine/rpkiHijack";
import { DEFAULT_ASPAS, DEFAULT_ROAS } from "../engine/topology";
import type {
  AnycastFailoverResult,
  HijackSimulationResult,
} from "../engine/types";
import type { TranslationDict } from "../i18n/translations";
import Tab02BestPathInspector from "./Tab02BestPathInspector";
import Tab03AnycastFailover from "./Tab03AnycastFailover";
import Tab04ConfigExport from "./Tab04ConfigExport";

export interface WorkbenchDeepProps {
  t: TranslationDict;
  hijackActive: boolean;
  enforceRpkiRov: boolean;
  enforceAspa: boolean;
  drainedPops: string[];
  prepends: Record<string, number>;
  trafficMultiplier: number;
  hijackResult: HijackSimulationResult;
  failoverResult: AnycastFailoverResult;
  onToggleDrain: (popCode: string) => void;
  onChangePrepend: (popCode: string, count: number) => void;
  onChangeMultiplier: (val: number) => void;
  onResetFailover: () => void;
  onCaptureStagePng: () => string;
}

const CLIENT_PROBES = [
  { label: "Hanoi Metro", lat: 21.0285, lon: 105.8542 },
  { label: "Munich Enterprise", lat: 48.1351, lon: 11.582 },
  { label: "Seattle Cloud", lat: 47.6062, lon: -122.3321 },
  { label: "Osaka Exchange", lat: 34.6937, lon: 135.5023 },
  { label: "New York Finance", lat: 40.7128, lon: -74.006 },
] as const;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export default function WorkbenchDeep({
  t,
  hijackActive,
  enforceRpkiRov,
  enforceAspa,
  drainedPops,
  prepends,
  trafficMultiplier,
  hijackResult,
  failoverResult,
  onToggleDrain,
  onChangePrepend,
  onChangeMultiplier,
  onResetFailover,
  onCaptureStagePng,
}: WorkbenchDeepProps) {
  const [probePrefix, setProbePrefix] = useState("203.0.113.0/24");
  const [probeAsPathText, setProbeAsPathText] = useState("64512 65001");

  const [convMode, setConvMode] = useState<ConvergenceScenarioMode>("RPKI_ROV_LOCAL_DROP");
  const [convDiameter, setConvDiameter] = useState(3);
  const [convRoutes, setConvRoutes] = useState(1100);
  const [convBfd, setConvBfd] = useState(true);

  const deferredProbePrefix = useDeferredValue(probePrefix);
  const deferredProbeAsPathText = useDeferredValue(probeAsPathText);
  const deferredConvMode = useDeferredValue(convMode);
  const deferredConvDiameter = useDeferredValue(convDiameter);
  const deferredConvRoutes = useDeferredValue(convRoutes);
  const deferredConvBfd = useDeferredValue(convBfd);
  const deferredDrainedPops = useDeferredValue(drainedPops);
  const deferredPrepends = useDeferredValue(prepends);

  const parsedAsPath = useMemo(() => {
    return deferredProbeAsPathText
      .trim()
      .split(/[\s,]+/)
      .map((s) => Number(s))
      .filter((n) => Number.isInteger(n) && n > 0);
  }, [deferredProbeAsPathText]);

  const debugRov = useMemo(() => {
    const originAsn = parsedAsPath.length > 0 ? parsedAsPath[parsedAsPath.length - 1] : 0;
    try {
      return validateRouteOrigin(deferredProbePrefix, originAsn);
    } catch {
      return {
        prefix: deferredProbePrefix,
        originAsn,
        status: "INVALID" as const,
        reason: "Malformed IPv4 CIDR syntax; expected A.B.C.D/prefixLen.",
        matchedRoa: null,
      };
    }
  }, [deferredProbePrefix, parsedAsPath]);

  const debugAspa = useMemo(() => verifyAsPathAspa(parsedAsPath), [parsedAsPath]);

  const clientAttractions = useMemo(
    () =>
      CLIENT_PROBES.map((probe) =>
        selectNearestAnycastPop({
          clientLabel: probe.label,
          clientLatitude: probe.lat,
          clientLongitude: probe.lon,
          drainedPops: deferredDrainedPops,
          asPathPrepends: deferredPrepends,
        })
      ),
    [deferredDrainedPops, deferredPrepends]
  );

  const convResult = useMemo(
    () =>
      computeBgpConvergence({
        mode: deferredConvMode,
        asDiameter: deferredConvDiameter,
        avgPeerRttMs: failoverResult.postFailoverGlobalRttMs * 2.5,
        routeCount: deferredConvRoutes,
        bfdEnabled: deferredConvBfd,
        mraiMs: deferredConvBfd ? 150 : 3000,
        holdTimerMs: 9000,
      }),
    [
      deferredConvMode,
      deferredConvDiameter,
      deferredConvRoutes,
      deferredConvBfd,
      failoverResult.postFailoverGlobalRttMs,
    ]
  );

  const handleExportA4Dossier = () => {
    const snapDataUrl = onCaptureStagePng();
    const posture = hijackActive ? hijackResult.globalPosture : "NOMINAL_ANYCAST";
    const rowsHtml = failoverResult.popStates
      .map(
        (p) =>
          `<tr><td>${escapeHtml(p.popCode)}</td><td>${escapeHtml(p.primaryIxp)}</td><td>${p.finalTrafficGbps.toFixed(1)} / ${p.capacityGbps}G</td><td>${p.utilizationPercent.toFixed(1)}%</td><td>${p.effectiveRttMs.toFixed(1)} ms</td><td>${escapeHtml(p.status)}</td></tr>`
      )
      .join("");

    const docHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Nomad BGP Anycast — A4 Incident &amp; RPKI Audit Brief</title>
  <style>
    @page { size: A4; margin: 14mm; }
    body { font-family: "Segoe UI", system-ui, sans-serif; color: #0f172a; margin: 0; padding: 20px; }
    h1 { font-size: 18px; margin: 0 0 4px; letter-spacing: 0.04em; }
    .sub { color: #475569; font-size: 12px; margin: 0 0 14px; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 14px; }
    .box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; }
    .lbl { font-size: 10px; color: #64748b; text-transform: uppercase; }
    .val { font-size: 16px; font-weight: 700; margin-top: 2px; }
    img { width: 100%; max-height: 260px; object-fit: cover; border-radius: 6px; border: 1px solid #cbd5e1; margin-bottom: 14px; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th, td { border-bottom: 1px solid #e2e8f0; text-align: left; padding: 6px 8px; }
    th { background: #f8fafc; font-size: 10px; text-transform: uppercase; color: #475569; }
  </style>
</head>
<body>
  <h1>NOMAD BGP ANYCAST — EXECUTIVE A4 BGP INCIDENT &amp; RPKI AUDIT</h1>
  <p class="sub">AS65001 // Prefix 203.0.113.0/24 // Posture: ${escapeHtml(posture)} // ROV: ${enforceRpkiRov ? "ENFORCED" : "MONITOR"} // ASPA: ${enforceAspa ? "ENFORCED" : "OFF"}</p>
  <div class="grid">
    <div class="box"><div class="lbl">Global Ingress</div><div class="val">${failoverResult.totalTrafficGbps.toFixed(0)} Gbps</div></div>
    <div class="box"><div class="lbl">Hijacked Share</div><div class="val">${(hijackActive ? hijackResult.hijackedPercent : 0).toFixed(1)}%</div></div>
    <div class="box"><div class="lbl">Weighted Global RTT</div><div class="val">${failoverResult.postFailoverGlobalRttMs.toFixed(2)} ms</div></div>
    <div class="box"><div class="lbl">BGP Convergence</div><div class="val">${convResult.convergenceTimeMs.toFixed(1)} ms</div></div>
  </div>
  ${snapDataUrl ? `<img src="${snapDataUrl}" alt="3D NORAD BGP War-Table Snapshot" />` : ""}
  <table>
    <thead><tr><th>PoP</th><th>Tier-1 IXP</th><th>Load / Cap</th><th>Util</th><th>Eff. RTT</th><th>Status</th></tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>
</body>
</html>`;

    const blob = new Blob([docHtml], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "nomad-bgp-incident-audit-a4.html";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="workbench-deep-flow">
      <section id="rpki-aspa" className="deep-section">
        <div className="panel-card">
          <div className="panel-header-row wrap-row">
            <div>
              <h2 className="panel-title">{t.secRpkiTitle}</h2>
              <p className="panel-subtitle">{t.secRpkiSub}</p>
            </div>
            <div className="preset-row">
              <button
                type="button"
                className="chip-btn chip-btn-crimson"
                onClick={() => {
                  startTransition(() => {
                    setProbePrefix("203.0.113.0/24");
                    setProbeAsPathText("64512");
                  });
                }}
              >
                /24 Origin Hijack
              </button>
              <button
                type="button"
                className="chip-btn chip-btn-amber"
                onClick={() => {
                  startTransition(() => {
                    setProbePrefix("203.0.113.0/24");
                    setProbeAsPathText("64512 65001");
                  });
                }}
              >
                Forged-Origin (64512 65001)
              </button>
              <button
                type="button"
                className="chip-btn"
                onClick={() => {
                  startTransition(() => {
                    setProbePrefix("203.0.113.0/25");
                    setProbeAsPathText("1299 65001");
                  });
                }}
              >
                MaxLen Violation (/25)
              </button>
              <button
                type="button"
                className="chip-btn chip-btn-emerald"
                onClick={() => {
                  startTransition(() => {
                    setProbePrefix("203.0.113.0/24");
                    setProbeAsPathText("1299 65001");
                  });
                }}
              >
                Clean Tier-1 (1299 65001)
              </button>
            </div>
          </div>

          <div className="rpki-debugger-grid">
            <div className="debugger-inputs">
              <label className="dbg-field">
                <span className="field-label">ANNOUNCED IPV4 PREFIX (CIDR)</span>
                <input
                  type="text"
                  className="dbg-input"
                  value={probePrefix}
                  onChange={(e) => setProbePrefix(e.target.value)}
                />
              </label>
              <label className="dbg-field">
                <span className="field-label">OBSERVED AS_PATH (SPACE-SEPARATED)</span>
                <input
                  type="text"
                  className="dbg-input"
                  value={probeAsPathText}
                  onChange={(e) => setProbeAsPathText(e.target.value)}
                />
              </label>
            </div>

            <div className="debugger-verdicts">
              <div className="verdict-card">
                <div className="diag-line">
                  <span className="field-label">RFC 6811 RPKI ROV</span>
                  <span
                    className={`status-badge ${
                      debugRov.status === "VALID"
                        ? "badge-emerald"
                        : debugRov.status === "INVALID"
                        ? "badge-crimson"
                        : "badge-amber"
                    }`}
                  >
                    {debugRov.status}
                  </span>
                </div>
                <p className="diag-note">{debugRov.reason}</p>
              </div>
              <div className="verdict-card">
                <div className="diag-line">
                  <span className="field-label">ASPA UPSTREAM PATH VERIFICATION</span>
                  <span
                    className={`status-badge ${
                      debugAspa.isValid ? "badge-emerald" : "badge-crimson"
                    }`}
                  >
                    {debugAspa.isValid ? "VALID_ASPA" : "INVALID_ASPA"}
                  </span>
                </div>
                <p className="diag-note">{debugAspa.reason}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="tables-two-col">
          <section className="panel-card">
            <div className="panel-header-row">
              <h3 className="panel-title">{t.popImpactTitle}</h3>
              <span className="mono-chip chip-cyan">1,650 GBPS TOTAL</span>
            </div>
            <div className="table-scroll">
              <table className="noc-table">
                <thead>
                  <tr>
                    <th>{t.colPop}</th>
                    <th>{t.colIxp}</th>
                    <th>{t.colTraffic}</th>
                    <th>{t.colHijacked}</th>
                    <th>{t.colState}</th>
                    <th>{t.colPath}</th>
                  </tr>
                </thead>
                <tbody>
                  {hijackResult.popImpacts.map((row) => {
                    const rowHijacked = hijackActive ? row.hijackedTrafficGbps : 0;
                    const rowPct = hijackActive ? row.hijackedPercent : 0;
                    const rowState = hijackActive ? row.activeRouteState : "CLEAN_ANYCAST";
                    const rowPath = hijackActive
                      ? row.observedPath
                      : row.observedPath.includes("64512")
                      ? "1299 65001"
                      : row.observedPath;
                    return (
                      <tr key={row.popCode}>
                        <td className="mono-strong">{row.popCode}</td>
                        <td>{row.primaryIxp}</td>
                        <td className="mono-num">{row.totalTrafficGbps.toFixed(0)} Gbps</td>
                        <td className={`mono-num ${rowHijacked > 0 ? "text-crimson" : "text-emerald"}`}>
                          {rowHijacked.toFixed(0)} Gbps ({rowPct.toFixed(0)}%)
                        </td>
                        <td>
                          <span
                            className={`status-badge ${
                              rowHijacked > 0 ? "badge-crimson" : "badge-emerald"
                            }`}
                          >
                            {rowState}
                          </span>
                        </td>
                        <td className="mono-num">{rowPath}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="panel-card">
            <div className="panel-header-row">
              <h3 className="panel-title">{t.roaTableTitle}</h3>
              <span className="mono-chip chip-emerald">RTR VRP SYNCED</span>
            </div>
            <div className="table-scroll">
              <table className="noc-table">
                <thead>
                  <tr>
                    <th>{t.colPrefix}</th>
                    <th>{t.colMaxLen}</th>
                    <th>{t.colOrigin}</th>
                    <th>{t.colTa}</th>
                  </tr>
                </thead>
                <tbody>
                  {DEFAULT_ROAS.map((roa) => (
                    <tr key={`${roa.prefix}-${roa.originAsn}`}>
                      <td className="mono-strong">{roa.prefix}</td>
                      <td className="mono-num">/{roa.maxLength}</td>
                      <td className="mono-num text-emerald">AS{roa.originAsn}</td>
                      <td>{roa.trustAnchor}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="aspa-strip">
              <span className="field-label">ASPA AUTHORIZED TRANSIT PROVIDERS</span>
              <div className="aspa-chips">
                {DEFAULT_ASPAS.map((aspa) => (
                  <div key={aspa.customerAsn} className="aspa-item">
                    <span className="mono-strong text-cyan">AS{aspa.customerAsn}</span>
                    <span className="mono-dim">
                      -&gt; {aspa.authorizedProviderAsns.map((p) => `AS${p}`).join(", ")}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
      </section>

      <section id="rfc4271" className="deep-section">
        <Tab02BestPathInspector t={t} />
      </section>

      <section id="failover" className="deep-section">
        <div className="tables-two-col">
          <section className="panel-card">
            <div className="panel-header-row">
              <h3 className="panel-title">{t.attractTitle}</h3>
              <span className="mono-chip chip-amber">HAVERSINE FIBER RTT</span>
            </div>
            <div className="table-scroll">
              <table className="noc-table">
                <thead>
                  <tr>
                    <th>CLIENT METRO</th>
                    <th>PRIMARY POP</th>
                    <th>EST. RTT</th>
                    <th>BACKUP POP</th>
                    <th>FAILOVER DELTA</th>
                  </tr>
                </thead>
                <tbody>
                  {clientAttractions.map((at) => (
                    <tr key={at.clientLabel}>
                      <td className="mono-strong">{at.clientLabel}</td>
                      <td>
                        <span className="status-badge badge-emerald">
                          {at.selectedPopCode} ({at.greatCircleKm} km)
                        </span>
                      </td>
                      <td className="mono-num text-cyan">{at.estimatedRttMs.toFixed(1)} ms</td>
                      <td className="mono-num">{at.backupPopCode}</td>
                      <td className="mono-num text-amber">+{at.failoverRttDeltaMs.toFixed(1)} ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="panel-card">
            <div className="panel-header-row">
              <h3 className="panel-title">{t.convTitle}</h3>
              <span className={`mono-chip ${convResult.slaCompliant ? "chip-emerald" : "chip-crimson"}`}>
                {convResult.slaCompliant ? "SLA <= 1000ms" : "SLA BREACH"}
              </span>
            </div>

            <div className="preset-row">
              {(
                [
                  ["RPKI_ROV_LOCAL_DROP", "RPKI Local Drop"],
                  ["GRACEFUL_SHUTDOWN_DRAIN", "RFC 8326 Drain"],
                  ["HARD_LINK_FAILURE", "Hard Link Cut"],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  className={`chip-btn ${convMode === mode ? "chip-btn-emerald" : ""}`}
                  onClick={() => startTransition(() => setConvMode(mode))}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="conv-controls">
              <label className="prepend-slider-row">
                <span>
                  AS Diameter: <strong>{convDiameter} hops</strong>
                </span>
                <input
                  type="range"
                  min="1"
                  max="6"
                  step="1"
                  value={convDiameter}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    startTransition(() => setConvDiameter(nextVal));
                  }}
                />
              </label>
              <label className="prepend-slider-row">
                <span>
                  Affected Prefixes: <strong>{convRoutes}</strong>
                </span>
                <input
                  type="range"
                  min="100"
                  max="5000"
                  step="100"
                  value={convRoutes}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    startTransition(() => setConvRoutes(nextVal));
                  }}
                />
              </label>
              <label className="inline-check">
                <input
                  type="checkbox"
                  checked={convBfd}
                  onChange={(e) => {
                    const nextVal = e.target.checked;
                    startTransition(() => setConvBfd(nextVal));
                  }}
                />
                <span>Fast BFD + RFC 8326 Fast Withdrawals (150ms)</span>
              </label>
            </div>

            <div className="diag-metrics-pair">
              <div className="mini-stat">
                <span>CONVERGENCE TIME</span>
                <strong className={convResult.slaCompliant ? "text-emerald" : "text-crimson"}>
                  {convResult.convergenceTimeMs.toFixed(1)} ms
                </strong>
              </div>
              <div className="mini-stat">
                <span>LOSS WINDOW / WITHDRAWS</span>
                <strong className="text-amber">
                  {convResult.packetLossWindowMs.toFixed(1)}ms · {convResult.withdrawBurstCount}
                </strong>
              </div>
            </div>
          </section>
        </div>

        <Tab03AnycastFailover
          t={t}
          drainedPops={drainedPops}
          prepends={prepends}
          trafficMultiplier={trafficMultiplier}
          failoverResult={failoverResult}
          hijackResult={hijackResult}
          hijackActive={hijackActive}
          onToggleDrain={onToggleDrain}
          onChangePrepend={onChangePrepend}
          onChangeMultiplier={onChangeMultiplier}
          onResetAll={onResetFailover}
        />
      </section>

      <section id="export" className="deep-section">
        <div className="audit-banner">
          <div>
            <span className="field-label">EXECUTIVE HANDOVER DOSSIER</span>
            <p className="diag-note">
              Generate a print-ready A4 BGP Incident &amp; RPKI Audit report embedding a live 3D War-Table snapshot.
            </p>
          </div>
          <button
            type="button"
            className="chip-btn chip-btn-amber"
            onClick={handleExportA4Dossier}
          >
            {t.expAuditPdf}
          </button>
        </div>

        <Tab04ConfigExport
          t={t}
          drainedPops={drainedPops}
          prepends={prepends}
          enforceRpkiRov={enforceRpkiRov}
          enforceAspa={enforceAspa}
        />
      </section>
    </div>
  );
}
