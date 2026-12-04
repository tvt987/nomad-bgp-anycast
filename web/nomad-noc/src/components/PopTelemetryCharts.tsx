import type { HijackSimulationResult, PopFailoverState } from "../engine/types";

interface PopTelemetryChartsProps {
  popStates: PopFailoverState[];
  hijackResult: HijackSimulationResult;
  hijackActive: boolean;
  latencyTitle: string;
  trafficTitle: string;
}

export function PopTelemetryCharts({
  popStates,
  hijackResult,
  hijackActive,
  latencyTitle,
  trafficTitle,
}: PopTelemetryChartsProps) {
  const impactMap = new Map(hijackResult.popImpacts.map((p) => [p.popCode, p]));

  const maxRtt = Math.max(
    60,
    ...popStates.map((p) => Math.max(p.baselineRttMs, p.effectiveRttMs)),
    hijackActive && hijackResult.hijackedPercent > 0 ? 110 : 0
  );

  const maxCap = Math.max(560, ...popStates.map((p) => Math.max(p.capacityGbps, p.finalTrafficGbps)));

  return (
    <div className="charts-grid">
      <section className="panel-card">
        <div className="panel-header-row">
          <h3 className="panel-title">{latencyTitle}</h3>
          <span className="mono-chip chip-cyan">8 TIER-1 IXPS</span>
        </div>
        <div className="svg-chart-wrap">
          <svg
            viewBox="0 0 560 220"
            className="telemetry-svg"
            role="img"
            aria-label={latencyTitle}
          >
            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
              const y = 180 - ratio * 150;
              const labelVal = Math.round(maxRtt * ratio);
              return (
                <g key={ratio}>
                  <line
                    x1="40"
                    y1={y}
                    x2="544"
                    y2={y}
                    stroke="rgba(56, 189, 248, 0.12)"
                    strokeDasharray="3 4"
                  />
                  <text
                    x="34"
                    y={y + 4}
                    textAnchor="end"
                    fill="#7C92B0"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {labelVal}
                  </text>
                </g>
              );
            })}

            {popStates.map((pop, idx) => {
              const groupX = 52 + idx * 61;
              const impact = impactMap.get(pop.popCode);
              const isHijacked = hijackActive && (impact?.hijackedPercent ?? 0) > 0;
              const baseH = (pop.baselineRttMs / maxRtt) * 150;
              const effectiveMs = isHijacked
                ? Math.round((pop.baselineRttMs + 68) * 10) / 10
                : pop.isDrained
                ? 0
                : pop.effectiveRttMs;
              const effH = (effectiveMs / maxRtt) * 150;
              const effColor = isHijacked
                ? "#EF4444"
                : pop.rttDeltaMs > 0
                ? "#F59E0B"
                : "#10B981";

              return (
                <g key={pop.popCode}>
                  <rect
                    x={groupX}
                    y={180 - baseH}
                    width="16"
                    height={Math.max(2, baseH)}
                    rx="2"
                    fill="rgba(56, 189, 248, 0.45)"
                  />
                  <rect
                    x={groupX + 19}
                    y={180 - effH}
                    width="16"
                    height={Math.max(pop.isDrained ? 2 : 3, effH)}
                    rx="2"
                    fill={pop.isDrained ? "rgba(148, 163, 184, 0.35)" : effColor}
                  />
                  <text
                    x={groupX + 17}
                    y={Math.max(18, 174 - Math.max(baseH, effH))}
                    textAnchor="middle"
                    fill={isHijacked ? "#FCA5A5" : "#CBD5E1"}
                    fontSize="9"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {pop.isDrained ? "DRAIN" : `${effectiveMs}ms`}
                  </text>
                  <text
                    x={groupX + 17}
                    y="198"
                    textAnchor="middle"
                    fill="#E2E8F0"
                    fontSize="11"
                    fontWeight="600"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {pop.popCode}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
        <div className="chart-legend">
          <span>
            <i className="legend-dot dot-cyan" /> Baseline RTT
          </span>
          <span>
            <i className="legend-dot dot-emerald" /> Nominal Active
          </span>
          <span>
            <i className="legend-dot dot-amber" /> Failover Delta
          </span>
          <span>
            <i className="legend-dot dot-crimson" /> Hijack Detour
          </span>
        </div>
      </section>

      <section className="panel-card">
        <div className="panel-header-row">
          <h3 className="panel-title">{trafficTitle}</h3>
          <span className="mono-chip chip-amber">CAPACITY HEADROOM</span>
        </div>
        <div className="svg-chart-wrap">
          <svg
            viewBox="0 0 560 220"
            className="telemetry-svg"
            role="img"
            aria-label={trafficTitle}
          >
            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
              const y = 180 - ratio * 150;
              const labelVal = Math.round(maxCap * ratio);
              return (
                <g key={ratio}>
                  <line
                    x1="44"
                    y1={y}
                    x2="544"
                    y2={y}
                    stroke="rgba(56, 189, 248, 0.12)"
                    strokeDasharray="3 4"
                  />
                  <text
                    x="38"
                    y={y + 4}
                    textAnchor="end"
                    fill="#7C92B0"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {labelVal}
                  </text>
                </g>
              );
            })}

            {popStates.map((pop, idx) => {
              const groupX = 56 + idx * 61;
              const impact = impactMap.get(pop.popCode);
              const capH = (pop.capacityGbps / maxCap) * 150;
              const hijackedGbps =
                hijackActive && !pop.isDrained ? (impact?.hijackedTrafficGbps ?? 0) : 0;
              const legitGbps = Math.max(0, pop.finalTrafficGbps - hijackedGbps);
              const legitH = (legitGbps / maxCap) * 150;
              const hijackH = (hijackedGbps / maxCap) * 150;

              const legitColor =
                pop.status === "OVERLOADED"
                  ? "#EF4444"
                  : pop.status === "DEGRADED_HIGH_LOAD" || pop.status === "PREPENDING"
                  ? "#F59E0B"
                  : "#10B981";

              return (
                <g key={pop.popCode}>
                  <rect
                    x={groupX}
                    y={180 - capH}
                    width="34"
                    height={capH}
                    rx="3"
                    fill="rgba(148, 163, 184, 0.10)"
                    stroke="rgba(148, 163, 184, 0.28)"
                    strokeWidth="1"
                  />
                  {legitH > 0 && (
                    <rect
                      x={groupX + 3}
                      y={180 - legitH}
                      width="28"
                      height={legitH}
                      rx="2"
                      fill={legitColor}
                    />
                  )}
                  {hijackH > 0 && (
                    <rect
                      x={groupX + 3}
                      y={180 - legitH - hijackH}
                      width="28"
                      height={hijackH}
                      rx="2"
                      fill="#EF4444"
                    />
                  )}
                  <text
                    x={groupX + 17}
                    y={Math.max(16, 174 - capH)}
                    textAnchor="middle"
                    fill="#94A3B8"
                    fontSize="9"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {Math.round(pop.finalTrafficGbps)}G
                  </text>
                  <text
                    x={groupX + 17}
                    y="198"
                    textAnchor="middle"
                    fill="#E2E8F0"
                    fontSize="11"
                    fontWeight="600"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {pop.popCode}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
        <div className="chart-legend">
          <span>
            <i className="legend-dot dot-slate" /> Max Capacity
          </span>
          <span>
            <i className="legend-dot dot-emerald" /> Clean Ingress
          </span>
          <span>
            <i className="legend-dot dot-amber" /> Shifted / High Load
          </span>
          <span>
            <i className="legend-dot dot-crimson" /> Hijacked / Overload
          </span>
        </div>
      </section>
    </div>
  );
}
