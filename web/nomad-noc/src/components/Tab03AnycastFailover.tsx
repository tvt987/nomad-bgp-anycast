import type {
  AnycastFailoverResult,
  HijackSimulationResult,
} from "../engine/types";
import type { TranslationDict } from "../i18n/translations";
import { PopTelemetryCharts } from "./PopTelemetryCharts";

interface Tab03AnycastFailoverProps {
  t: TranslationDict;
  drainedPops: string[];
  prepends: Record<string, number>;
  trafficMultiplier: number;
  failoverResult: AnycastFailoverResult;
  hijackResult: HijackSimulationResult;
  hijackActive: boolean;
  onToggleDrain: (popCode: string) => void;
  onChangePrepend: (popCode: string, count: number) => void;
  onChangeMultiplier: (val: number) => void;
  onResetAll: () => void;
}

export default function Tab03AnycastFailover({
  t,
  drainedPops,
  prepends,
  trafficMultiplier,
  failoverResult,
  hijackResult,
  hijackActive,
  onToggleDrain,
  onChangePrepend,
  onChangeMultiplier,
  onResetAll,
}: Tab03AnycastFailoverProps) {
  const activeHealthyCount = 8 - drainedPops.length;

  return (
    <div className="tab-stack">
      <section className="panel-card">
        <div className="panel-header-row wrap-row">
          <div>
            <h2 className="panel-title">{t.fcTitle}</h2>
            <p className="panel-subtitle">{t.fcSubtitle}</p>
          </div>
          <div className="failover-top-controls">
            <label className="multiplier-control">
              <span>{t.fcSurgeLabel}: {trafficMultiplier.toFixed(2)}x</span>
              <input
                type="range"
                min="0.5"
                max="2.0"
                step="0.1"
                value={trafficMultiplier}
                onChange={(e) => onChangeMultiplier(Number(e.target.value))}
              />
            </label>
            <button type="button" className="chip-btn" onClick={onResetAll}>
              {t.fcResetAll}
            </button>
          </div>
        </div>

        <div
          className={`sla-banner ${
            failoverResult.allPopsWithinCapacity ? "sla-emerald" : "sla-crimson"
          }`}
        >
          <span>
            {failoverResult.allPopsWithinCapacity ? t.fcWithinCap : t.fcOverloaded}
          </span>
          <span className="mono-strong">
            SHIFTED: {failoverResult.totalShiftedTrafficGbps.toFixed(1)} Gbps // RTT DELTA:{" "}
            {failoverResult.globalRttDeltaMs >= 0 ? "+" : ""}
            {failoverResult.globalRttDeltaMs.toFixed(2)} ms
          </span>
        </div>

        <div className="pop-cards-grid">
          {failoverResult.popStates.map((pop) => {
            const disableDrain = !pop.isDrained && activeHealthyCount <= 1;
            const prependVal = prepends[pop.popCode] ?? 0;
            const statusClass =
              pop.status === "DRAINED"
                ? "badge-amber"
                : pop.status === "OVERLOADED"
                ? "badge-crimson"
                : pop.status === "DEGRADED_HIGH_LOAD" || pop.status === "PREPENDING"
                ? "badge-amber"
                : "badge-emerald";

            return (
              <article
                key={pop.popCode}
                className={`pop-control-card ${pop.isDrained ? "pop-card-drained" : ""}`}
              >
                <div className="pop-card-head">
                  <div>
                    <div className="pop-code-title">
                      {pop.popCode} <span className="pop-city-sub">{pop.city}</span>
                    </div>
                    <div className="pop-ixp-sub">{pop.primaryIxp}</div>
                  </div>
                  <span className={`status-badge ${statusClass}`}>{pop.status}</span>
                </div>

                <div className="pop-metrics-grid">
                  <div>
                    <span className="field-label">LOAD / CAP</span>
                    <div className="mono-strong">
                      {pop.finalTrafficGbps.toFixed(0)} / {pop.capacityGbps.toFixed(0)}G
                    </div>
                  </div>
                  <div>
                    <span className="field-label">UTIL</span>
                    <div
                      className={`mono-strong ${
                        pop.utilizationPercent > 100
                          ? "text-crimson"
                          : pop.utilizationPercent >= 85
                          ? "text-amber"
                          : "text-emerald"
                      }`}
                    >
                      {pop.utilizationPercent.toFixed(1)}%
                    </div>
                  </div>
                  <div>
                    <span className="field-label">EFF. RTT</span>
                    <div className="mono-strong text-cyan">
                      {pop.isDrained ? "--" : `${pop.effectiveRttMs.toFixed(1)}ms`}
                    </div>
                  </div>
                </div>

                <div className="util-bar-track">
                  <div
                    className={`util-bar-fill ${
                      pop.utilizationPercent > 100
                        ? "fill-crimson"
                        : pop.utilizationPercent >= 85
                        ? "fill-amber"
                        : "fill-emerald"
                    }`}
                    style={{ width: `${Math.min(100, pop.utilizationPercent)}%` }}
                  />
                </div>

                <label className="prepend-slider-row">
                  <span>
                    {t.fcPrependLabel}: <strong>x{prependVal}</strong>
                  </span>
                  <input
                    type="range"
                    min="0"
                    max="5"
                    step="1"
                    disabled={pop.isDrained}
                    value={prependVal}
                    onChange={(e) => onChangePrepend(pop.popCode, Number(e.target.value))}
                  />
                </label>

                <button
                  type="button"
                  disabled={disableDrain}
                  className={`pop-drain-btn ${
                    pop.isDrained ? "pop-restore-style" : "pop-drain-style"
                  }`}
                  onClick={() => onToggleDrain(pop.popCode)}
                >
                  {pop.isDrained ? t.fcRestoreBtn : t.fcDrainBtn} ({pop.popCode})
                </button>
              </article>
            );
          })}
        </div>
      </section>

      <PopTelemetryCharts
        popStates={failoverResult.popStates}
        hijackResult={hijackResult}
        hijackActive={hijackActive}
        latencyTitle={t.chartLatencyTitle}
        trafficTitle={t.chartTrafficTitle}
      />

      <section className="panel-card">
        <div className="panel-header-row">
          <h3 className="panel-title">{t.fcFlowsTitle}</h3>
          <span className="mono-chip chip-amber">{failoverResult.shiftFlows.length} FLOWS</span>
        </div>

        {failoverResult.shiftFlows.length === 0 ? (
          <p className="empty-flows-note">{t.fcNoFlows}</p>
        ) : (
          <div className="table-scroll">
            <table className="noc-table">
              <thead>
                <tr>
                  <th>SOURCE POP</th>
                  <th>TARGET POP</th>
                  <th>SHIFTED TRAFFIC</th>
                  <th>ADDED BACKBONE RTT</th>
                  <th>STEERING MECHANISM</th>
                </tr>
              </thead>
              <tbody>
                {failoverResult.shiftFlows.map((flow, idx) => (
                  <tr key={`${flow.fromPop}-${flow.toPop}-${idx}`}>
                    <td className="mono-strong text-amber">{flow.fromPop}</td>
                    <td className="mono-strong text-emerald">{flow.toPop}</td>
                    <td className="mono-num">{flow.shiftedGbps.toFixed(1)} Gbps</td>
                    <td className="mono-num text-cyan">+{flow.interPopAddedRttMs.toFixed(1)} ms</td>
                    <td>
                      <span className="status-badge badge-cyan">{flow.reason}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
