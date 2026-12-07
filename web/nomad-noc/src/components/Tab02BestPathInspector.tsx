import { startTransition, useDeferredValue, useMemo, useState } from "react";
import { selectRfc4271BestPath } from "../engine/rfc4271";
import { buildDefaultBestPathCandidates, PRIMARY_ANYCAST_PREFIX } from "../engine/topology";
import type { BgpOriginType, BgpPeerType, BgpRouteCandidate } from "../engine/types";
import type { TranslationDict } from "../i18n/translations";

interface Tab02BestPathInspectorProps {
  t: TranslationDict;
}

export default function Tab02BestPathInspector({ t }: Tab02BestPathInspectorProps) {
  const [candidates, setCandidates] = useState<BgpRouteCandidate[]>(() =>
    buildDefaultBestPathCandidates()
  );
  const [enforceRov, setEnforceRov] = useState(true);
  const [enforceAspa, setEnforceAspa] = useState(true);
  const [alwaysCompareMed, setAlwaysCompareMed] = useState(true);

  const deferredCandidates = useDeferredValue(candidates);
  const deferredEnforceRov = useDeferredValue(enforceRov);
  const deferredEnforceAspa = useDeferredValue(enforceAspa);
  const deferredAlwaysCompareMed = useDeferredValue(alwaysCompareMed);

  const result = useMemo(
    () =>
      selectRfc4271BestPath({
        prefix: PRIMARY_ANYCAST_PREFIX,
        candidates: deferredCandidates,
        enforceRpkiRov: deferredEnforceRov,
        enforceAspa: deferredEnforceAspa,
        alwaysCompareMed: deferredAlwaysCompareMed,
      }),
    [deferredCandidates, deferredEnforceRov, deferredEnforceAspa, deferredAlwaysCompareMed]
  );

  const updateCandidate = (
    routeId: string,
    patch: Partial<BgpRouteCandidate>
  ) => {
    startTransition(() => {
      setCandidates((prev) =>
        prev.map((c) => (c.routeId === routeId ? { ...c, ...patch } : c))
      );
    });
  };

  const applyPreset = (
    preset: "default" | "hijack_off" | "hijack_on" | "forged_aspa" | "med_tie"
  ) => {
    const base = buildDefaultBestPathCandidates();
    startTransition(() => {
      if (preset === "default") {
        setCandidates(base);
        setEnforceRov(true);
        setEnforceAspa(true);
        setAlwaysCompareMed(true);
        return;
      }

      if (preset === "forged_aspa") {
        const forged: BgpRouteCandidate = {
          routeId: "RT-FORGED-AS64512",
          popCode: "ROGUE",
          prefix: PRIMARY_ANYCAST_PREFIX,
          nextHop: "198.51.100.254",
          weight: 200,
          localPref: 250,
          asPath: [64512, 65001],
          origin: "IGP",
          med: 1,
          peerType: "EBGP",
          igpMetric: 3,
          routerId: "198.51.100.254",
        };
        setCandidates([forged, ...base]);
        setEnforceRov(true);
        setEnforceAspa(true);
        setAlwaysCompareMed(true);
        return;
      }

      if (preset === "hijack_off" || preset === "hijack_on") {
        const rogue: BgpRouteCandidate = {
          routeId: "RT-ROGUE-AS64512",
          popCode: "ROGUE",
          prefix: PRIMARY_ANYCAST_PREFIX,
          nextHop: "198.51.100.254",
          weight: 0,
          localPref: 200,
          asPath: [64512],
          origin: "IGP",
          med: 1,
          peerType: "EBGP",
          igpMetric: 5,
          routerId: "198.51.100.254",
        };
        setCandidates([rogue, ...base]);
        const shield = preset === "hijack_on";
        setEnforceRov(shield);
        setEnforceAspa(shield);
        setAlwaysCompareMed(true);
        return;
      }

      // MED / IGP / Router-ID tie-breaker preset
      setCandidates(
        base.map((c) => ({
          ...c,
          weight: 0,
          localPref: 200,
          asPath: [1299, 65001],
          origin: "IGP",
          med: c.popCode === "SGN" || c.popCode === "SIN" ? 10 : 25,
          peerType: "EBGP",
          igpMetric: c.popCode === "SGN" || c.popCode === "SIN" ? 12 : 18,
        }))
      );
      setEnforceRov(true);
      setEnforceAspa(true);
      setAlwaysCompareMed(true);
    });
  };

  return (
    <div className="tab-stack">
      <section className="panel-card">
        <div className="panel-header-row wrap-row">
          <div>
            <h2 className="panel-title">{t.bpTitle}</h2>
            <p className="panel-subtitle">{t.bpSubtitle}</p>
          </div>
          <div className="preset-row">
            <button type="button" className="chip-btn" onClick={() => applyPreset("default")}>
              {t.bpPresetDefault}
            </button>
            <button
              type="button"
              className="chip-btn chip-btn-crimson"
              onClick={() => applyPreset("hijack_off")}
            >
              {t.bpPresetHijackNoRov}
            </button>
            <button
              type="button"
              className="chip-btn chip-btn-emerald"
              onClick={() => applyPreset("hijack_on")}
            >
              {t.bpPresetHijackWithRov}
            </button>
            <button
              type="button"
              className="chip-btn chip-btn-amber"
              onClick={() => applyPreset("forged_aspa")}
            >
              {t.bpPresetForgedAspa}
            </button>
            <button type="button" className="chip-btn" onClick={() => applyPreset("med_tie")}>
              {t.bpPresetMedTie}
            </button>
          </div>
        </div>

        <div className="policy-toggle-bar">
          <label className="inline-check">
            <input
              type="checkbox"
              checked={enforceRov}
              onChange={(e) => {
                const nextVal = e.target.checked;
                startTransition(() => setEnforceRov(nextVal));
              }}
            />
            <span>{t.bpToggleRov}</span>
          </label>
          <label className="inline-check">
            <input
              type="checkbox"
              checked={enforceAspa}
              onChange={(e) => {
                const nextVal = e.target.checked;
                startTransition(() => setEnforceAspa(nextVal));
              }}
            />
            <span>{t.bpToggleAspa}</span>
          </label>
          <label className="inline-check">
            <input
              type="checkbox"
              checked={alwaysCompareMed}
              onChange={(e) => {
                const nextVal = e.target.checked;
                startTransition(() => setAlwaysCompareMed(nextVal));
              }}
            />
            <span>{t.bpToggleMed}</span>
          </label>
        </div>

        <div
          className={`winner-callout ${
            result.selectedRoute?.routeId.includes("ROGUE")
              ? "winner-crimson"
              : result.selectedRoute
              ? "winner-emerald"
              : "winner-amber"
          }`}
        >
          <div>
            <span className="field-label">{t.bpWinnerBanner}</span>
            <div className="winner-route-title">
              {result.selectedRoute
                ? `${result.selectedRoute.routeId} (${result.selectedRoute.popCode} // AS_PATH: ${result.selectedRoute.asPath.join(" ")})`
                : "NO VALID ROUTE SELECTED"}
            </div>
          </div>
          <div className="winner-meta-right">
            <span className="field-label">{t.bpDecidedBy}</span>
            <strong className="mono-strong text-cyan">{result.decidingCriterion}</strong>
          </div>
        </div>
      </section>

      <section className="panel-card">
        <div className="panel-header-row">
          <h3 className="panel-title">{t.bpWaterfallTitle}</h3>
          <span className="mono-chip chip-cyan">
            {result.validCandidateCount} VALID / {result.rejectedByRpkiCount} RPKI DROPPED
          </span>
        </div>

        <div className="waterfall-grid">
          {result.steps.map((step) => (
            <div
              key={`${step.stepOrder}-${step.criterion}`}
              className={`step-card ${step.decidedHere ? "step-decided" : ""}`}
            >
              <div className="step-top">
                <span className="step-num">STEP {step.stepOrder}</span>
                <span className="step-criterion">{step.criterion}</span>
              </div>
              <p className="step-rule">{step.ruleSummary}</p>
              <div className="step-val">
                WIN: <strong>{step.winningValue}</strong>
              </div>
              <div className="step-counts">
                <span className="text-emerald">KEEP: {step.survivingRouteIds.length}</span>
                <span className={step.eliminatedRouteIds.length > 0 ? "text-crimson" : "mono-dim"}>
                  DROP: {step.eliminatedRouteIds.length}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="panel-card">
        <div className="panel-header-row">
          <h3 className="panel-title">{t.bpCandidatesTitle}</h3>
          <button
            type="button"
            className="chip-btn"
            onClick={() => applyPreset("default")}
          >
            {t.bpReset}
          </button>
        </div>

        <div className="table-scroll">
          <table className="noc-table editable-table">
            <thead>
              <tr>
                <th>ROUTE ID</th>
                <th>POP</th>
                <th>RPKI</th>
                <th>WEIGHT</th>
                <th>LOCAL_PREF</th>
                <th>AS_PATH</th>
                <th>ORIGIN</th>
                <th>MED</th>
                <th>PEER</th>
                <th>IGP</th>
                <th>ROUTER ID</th>
                <th>STATUS</th>
              </tr>
            </thead>
            <tbody>
              {result.evaluatedCandidates.map((ev) => {
                const c = ev.route;
                return (
                  <tr key={c.routeId} className={ev.isWinner ? "row-winner" : ""}>
                    <td className="mono-strong">{c.routeId}</td>
                    <td className="mono-num">{c.popCode}</td>
                    <td>
                      <span
                        className={`status-badge ${
                          ev.rovStatus === "VALID"
                            ? "badge-emerald"
                            : ev.rovStatus === "INVALID"
                            ? "badge-crimson"
                            : "badge-amber"
                        }`}
                      >
                        {ev.rovStatus}
                      </span>
                    </td>
                    <td>
                      <input
                        type="number"
                        className="cell-input"
                        value={c.weight}
                        aria-label={`Weight for ${c.routeId}`}
                        onChange={(e) =>
                          updateCandidate(c.routeId, { weight: Number(e.target.value) || 0 })
                        }
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        className="cell-input"
                        value={c.localPref}
                        aria-label={`LocalPref for ${c.routeId}`}
                        onChange={(e) =>
                          updateCandidate(c.routeId, { localPref: Number(e.target.value) || 0 })
                        }
                      />
                    </td>
                    <td className="mono-num">{c.asPath.join(" ")}</td>
                    <td>
                      <select
                        className="cell-select"
                        value={c.origin}
                        aria-label={`Origin for ${c.routeId}`}
                        onChange={(e) =>
                          updateCandidate(c.routeId, { origin: e.target.value as BgpOriginType })
                        }
                      >
                        <option value="IGP">IGP</option>
                        <option value="EGP">EGP</option>
                        <option value="INCOMPLETE">INCOMPLETE</option>
                      </select>
                    </td>
                    <td>
                      <input
                        type="number"
                        className="cell-input"
                        value={c.med}
                        aria-label={`MED for ${c.routeId}`}
                        onChange={(e) =>
                          updateCandidate(c.routeId, { med: Number(e.target.value) || 0 })
                        }
                      />
                    </td>
                    <td>
                      <select
                        className="cell-select"
                        value={c.peerType}
                        aria-label={`Peer Type for ${c.routeId}`}
                        onChange={(e) =>
                          updateCandidate(c.routeId, { peerType: e.target.value as BgpPeerType })
                        }
                      >
                        <option value="EBGP">EBGP</option>
                        <option value="IBGP">IBGP</option>
                      </select>
                    </td>
                    <td>
                      <input
                        type="number"
                        className="cell-input"
                        value={c.igpMetric}
                        aria-label={`IGP Metric for ${c.routeId}`}
                        onChange={(e) =>
                          updateCandidate(c.routeId, { igpMetric: Number(e.target.value) || 0 })
                        }
                      />
                    </td>
                    <td className="mono-num">{c.routerId}</td>
                    <td>
                      {ev.isWinner ? (
                        <span className="status-badge badge-emerald">BEST PATH</span>
                      ) : (
                        <span className="status-badge badge-slate">
                          {ev.eliminatedAtCriterion ?? "ELIMINATED"}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
