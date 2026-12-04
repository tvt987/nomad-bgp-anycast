import { useRef } from "react";
import { DEFAULT_ASPAS, DEFAULT_ROAS } from "../engine/topology";
import type {
  HijackAttackMode,
  HijackSimulationResult,
  PopFailoverState,
} from "../engine/types";
import type { TranslationDict } from "../i18n/translations";
import { BgpGlobe3D, type CameraPreset } from "./BgpGlobe3D";
import { PopTelemetryCharts } from "./PopTelemetryCharts";

interface Tab01GlobeShieldProps {
  t: TranslationDict;
  hijackActive: boolean;
  enforceRpkiRov: boolean;
  enforceAspa: boolean;
  attackMode: HijackAttackMode;
  cameraPreset: CameraPreset;
  drainedPops: string[];
  hijackResult: HijackSimulationResult;
  popStates: PopFailoverState[];
  motionPaused: boolean;
  cameraResetToken: number;
  onToggleMotionPaused: () => void;
  onLaunchHijack: () => void;
  onEnforceRpki: () => void;
  onResetNormal: () => void;
  onToggleAspa: () => void;
  onChangeAttackMode: (mode: HijackAttackMode) => void;
  onChangeCamera: (preset: CameraPreset) => void;
}

export default function Tab01GlobeShield({
  t,
  hijackActive,
  enforceRpkiRov,
  enforceAspa,
  attackMode,
  cameraPreset,
  drainedPops,
  hijackResult,
  popStates,
  motionPaused,
  cameraResetToken,
  onToggleMotionPaused,
  onLaunchHijack,
  onEnforceRpki,
  onResetNormal,
  onToggleAspa,
  onChangeAttackMode,
  onChangeCamera,
}: Tab01GlobeShieldProps) {
  const fpsPillRef = useRef<HTMLSpanElement | null>(null);
  const isBlackhole = hijackActive && hijackResult.hijackedPercent > 0;
  const isShielded = hijackActive && hijackResult.hijackedPercent === 0;

  return (
    <div className="tab-stack">
      <div className="globe-hero-grid">
        <section className="panel-card globe-stage-card">
          <div className="panel-header-row wrap-row">
            <div>
              <h2 className="panel-title">{t.globeTitle}</h2>
              <p className="panel-subtitle">{t.globeSubtitle}</p>
            </div>
            <div className="camera-btn-group" role="group" aria-label="Camera Presets">
              {(["GLOBAL", "HIJACK_AS", "POLAR"] as CameraPreset[]).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`cam-btn ${cameraPreset === preset ? "cam-btn-active" : ""}`}
                  onClick={() => onChangeCamera(preset)}
                >
                  {preset === "GLOBAL"
                    ? t.camGlobal
                    : preset === "HIJACK_AS"
                    ? t.camHijack
                    : t.camPolar}
                </button>
              ))}
              <button
                type="button"
                className={`cam-btn ${motionPaused ? "cam-btn-active" : ""}`}
                onClick={onToggleMotionPaused}
                title="Space"
              >
                {motionPaused ? t.motionResume : t.motionPause}
              </button>
              <span ref={fpsPillRef} className="mono-chip chip-fps" aria-label="Live Frame Rate">
                60 FPS | 16.7ms
              </span>
            </div>
          </div>

          <div className="globe-viewport-shell">
            <BgpGlobe3D
              hijackActive={hijackActive}
              enforceRpkiRov={enforceRpkiRov}
              enforceAspa={enforceAspa}
              drainedPops={drainedPops}
              cameraPreset={cameraPreset}
              hijackResult={hijackResult}
              svgFallbackNotice={t.svgFallbackNotice}
              motionPaused={motionPaused}
              cameraResetToken={cameraResetToken}
              fpsPillRef={fpsPillRef}
            />
            <div className="globe-hud-overlay">
              <span
                className={`hud-pill ${
                  isBlackhole
                    ? "hud-pill-crimson"
                    : isShielded
                    ? "hud-pill-emerald"
                    : "hud-pill-cyan"
                }`}
              >
                {isBlackhole
                  ? hijackResult.globalPosture === "PARTIAL_LEAK_ASPA_REQUIRED"
                    ? t.posturePartialLeak
                    : t.postureBlackhole
                  : isShielded
                  ? t.postureShielded
                  : t.postureHealthy}
              </span>
              <span className="hud-pill hud-pill-dark">
                PREFIX: 203.0.113.0/24 // VICTIM AS65001
              </span>
            </div>
          </div>
        </section>

        <aside className="panel-card shield-control-card">
          <div className="panel-header-row">
            <h3 className="panel-title">RPKI HIJACK WAR ROOM</h3>
            <span className={`mono-chip ${isBlackhole ? "chip-crimson" : "chip-emerald"}`}>
              {hijackActive ? hijackResult.globalPosture : "READY"}
            </span>
          </div>

          <div className="action-stack">
            <button
              type="button"
              className={`cta-btn cta-crimson ${isBlackhole ? "cta-pulsing" : ""}`}
              onClick={onLaunchHijack}
            >
              {t.btnLaunchHijack}
            </button>
            <button
              type="button"
              className={`cta-btn cta-emerald ${enforceRpkiRov ? "cta-engaged" : ""}`}
              onClick={onEnforceRpki}
            >
              {t.btnEnforceRpki}
            </button>
            <button type="button" className="cta-btn cta-ghost" onClick={onResetNormal}>
              {t.btnResetNormal}
            </button>
          </div>

          <div className="control-divider" />

          <div className="mode-selector">
            <span className="field-label">ATTACK VECTOR</span>
            <div className="segmented-control">
              <button
                type="button"
                className={`seg-btn ${attackMode === "MORE_SPECIFIC_ORIGIN_HIJACK" ? "seg-active" : ""}`}
                onClick={() => onChangeAttackMode("MORE_SPECIFIC_ORIGIN_HIJACK")}
              >
                {t.attackModeOrigin}
              </button>
              <button
                type="button"
                className={`seg-btn ${attackMode === "FORGED_ORIGIN_PATH_LEAK" ? "seg-active" : ""}`}
                onClick={() => onChangeAttackMode("FORGED_ORIGIN_PATH_LEAK")}
              >
                {t.attackModeForged}
              </button>
            </div>
          </div>

          <label className="switch-row">
            <span>{t.toggleAspa}</span>
            <input
              type="checkbox"
              checked={enforceAspa}
              onChange={onToggleAspa}
              aria-label={t.toggleAspa}
            />
          </label>

          <div className="rov-diagnostic-box">
            <span className="field-label">THREAT VECTOR: AS64512 -&gt; 203.0.113.0/24</span>
            <div className="diag-line">
              <span>RPKI ROA CHECK</span>
              <strong
                className={
                  hijackResult.rogueRovValidation.status === "INVALID"
                    ? "text-crimson"
                    : "text-emerald"
                }
              >
                {hijackResult.rogueRovValidation.status}
              </strong>
            </div>
            <p className="diag-note">{hijackResult.rogueRovValidation.reason}</p>
            <div className="diag-line">
              <span>ASPA PATH CHECK</span>
              <strong
                className={
                  hijackResult.rogueAspaVerification.isValid ? "text-emerald" : "text-amber"
                }
              >
                {hijackResult.rogueAspaVerification.isValid ? "VALID" : "INVALID_ASPA"}
              </strong>
            </div>
            <p className="diag-note">{hijackResult.rogueAspaVerification.reason}</p>
            <div className="diag-metrics-pair">
              <div className="mini-stat">
                <span>HIJACKED</span>
                <strong className={isBlackhole ? "text-crimson" : "text-emerald"}>
                  {hijackActive ? `${hijackResult.hijackedPercent.toFixed(1)}%` : "0.0%"}
                </strong>
              </div>
              <div className="mini-stat">
                <span>ROGUE DROP RATE</span>
                <strong className="text-cyan">
                  {hijackActive ? `${hijackResult.rogueDropRatePercent.toFixed(0)}%` : "100%"}
                </strong>
              </div>
            </div>
          </div>
        </aside>
      </div>

      <PopTelemetryCharts
        popStates={popStates}
        hijackResult={hijackResult}
        hijackActive={hijackActive}
        latencyTitle={t.chartLatencyTitle}
        trafficTitle={t.chartTrafficTitle}
      />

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
                    ? `1299 65001`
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
    </div>
  );
}
