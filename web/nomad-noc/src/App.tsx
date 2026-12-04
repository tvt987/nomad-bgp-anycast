import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { simulateAnycastFailover } from "./engine/anycastFailover";
import { simulateBgpHijack } from "./engine/rpkiHijack";
import type { HijackAttackMode } from "./engine/types";
import { resolveStudioShortcut } from "./engine/wave9Runtime";
import { TRANSLATIONS, type Lang } from "./i18n/translations";
import type { CameraPreset } from "./components/BgpGlobe3D";

const Tab01GlobeShield = lazy(() => import("./components/Tab01GlobeShield"));
const Tab02BestPathInspector = lazy(() => import("./components/Tab02BestPathInspector"));
const Tab03AnycastFailover = lazy(() => import("./components/Tab03AnycastFailover"));
const Tab04ConfigExport = lazy(() => import("./components/Tab04ConfigExport"));

type WorkbenchTab = "tab01" | "tab02" | "tab03" | "tab04";

export default function App() {
  const [lang, setLang] = useState<Lang>("en");
  const [activeTab, setActiveTab] = useState<WorkbenchTab>("tab01");

  // Shared NOC state synchronized across 3D Globe, Failover, and Router Config Export
  const [hijackActive, setHijackActive] = useState(false);
  const [enforceRpkiRov, setEnforceRpkiRov] = useState(false);
  const [enforceAspa, setEnforceAspa] = useState(true);
  const [attackMode, setAttackMode] = useState<HijackAttackMode>("MORE_SPECIFIC_ORIGIN_HIJACK");
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("GLOBAL");

  const [drainedPops, setDrainedPops] = useState<string[]>([]);
  const [prepends, setPrepends] = useState<Record<string, number>>({});
  const [trafficMultiplier, setTrafficMultiplier] = useState(1.0);
  const [motionPaused, setMotionPaused] = useState(false);
  const [cameraResetToken, setCameraResetToken] = useState(0);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const t = TRANSLATIONS[lang];

  useEffect(() => {
    const tabIds: readonly WorkbenchTab[] = ["tab01", "tab02", "tab03", "tab04"];
    const onKeyDown = (e: KeyboardEvent) => {
      const action = resolveStudioShortcut(e);
      if (!action) return;
      if (action.type === "tab") {
        setActiveTab(tabIds[action.index]);
      } else if (action.type === "togglePause") {
        e.preventDefault();
        setMotionPaused((prev) => !prev);
      } else if (action.type === "resetCamera") {
        setCameraPreset("GLOBAL");
        setCameraResetToken((prev) => prev + 1);
      } else if (action.type === "toggleLang") {
        setLang((prev) => (prev === "en" ? "vi" : "en"));
      } else if (action.type === "toggleHelp") {
        setShortcutsOpen((prev) => !prev);
      } else if (action.type === "closeHelp") {
        setShortcutsOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const hijackResult = useMemo(
    () =>
      simulateBgpHijack({
        enforceRpkiRov,
        enforceAspa,
        attackMode,
      }),
    [enforceRpkiRov, enforceAspa, attackMode]
  );

  const failoverResult = useMemo(
    () =>
      simulateAnycastFailover({
        drainedPops,
        asPathPrepends: prepends,
        globalTrafficMultiplier: trafficMultiplier,
      }),
    [drainedPops, prepends, trafficMultiplier]
  );

  const handleLaunchHijack = () => {
    setHijackActive(true);
    setEnforceRpkiRov(false);
    setCameraPreset("HIJACK_AS");
  };

  const handleEnforceRpki = () => {
    setEnforceRpkiRov(true);
    if (attackMode === "FORGED_ORIGIN_PATH_LEAK") {
      setEnforceAspa(true);
    }
    setCameraPreset("GLOBAL");
  };

  const handleResetNormal = () => {
    setHijackActive(false);
    setEnforceRpkiRov(true);
    setEnforceAspa(true);
    setCameraPreset("GLOBAL");
  };

  const handleToggleDrain = (popCode: string) => {
    setDrainedPops((prev) => {
      if (prev.includes(popCode)) {
        return prev.filter((p) => p !== popCode);
      }
      if (prev.length >= 7) {
        return prev;
      }
      return [...prev, popCode];
    });
  };

  const handleChangePrepend = (popCode: string, count: number) => {
    setPrepends((prev) => ({ ...prev, [popCode]: count }));
  };

  const handleResetFailover = () => {
    setDrainedPops([]);
    setPrepends({});
    setTrafficMultiplier(1.0);
  };

  const isBlackhole = hijackActive && hijackResult.hijackedPercent > 0;
  const isShielded = hijackActive && hijackResult.hijackedPercent === 0;
  const displayHijackPct = hijackActive ? hijackResult.hijackedPercent : 0.0;

  return (
    <div className="noc-shell">
      <header className="noc-header">
        <div className="brand-block">
          <div className="brand-emblem" aria-hidden="true">
            <svg viewBox="0 0 36 36" width="32" height="32" fill="none">
              <circle cx="18" cy="18" r="15" stroke="#38BDF8" strokeWidth="1.5" strokeOpacity="0.65" />
              <ellipse cx="18" cy="18" rx="7.5" ry="15" stroke="#10B981" strokeWidth="1.4" />
              <line x1="3" y1="18" x2="33" y2="18" stroke="#38BDF8" strokeWidth="1.2" strokeOpacity="0.55" />
              <circle cx="18" cy="18" r="3.2" fill="#F59E0B" />
            </svg>
          </div>
          <div className="brand-text-col">
            <div className="brand-title-row">
              <h1 className="brand-title">{t.brandTitle}</h1>
              <span className="header-pill pill-cyan">{t.badgeVersion}</span>
              <span className="header-pill pill-amber">{t.badgeRfc}</span>
            </div>
            <p className="brand-subtitle">{t.brandSubtitle}</p>
          </div>
        </div>

        <div className="header-actions">
          <button
            type="button"
            className={`shortcut-trigger ${shortcutsOpen ? "active" : ""}`}
            onClick={() => setShortcutsOpen((prev) => !prev)}
            aria-expanded={shortcutsOpen}
            aria-label={t.shortcutsTitle}
            title="?"
          >
            {t.shortcutsTrigger}
          </button>
          <button
            type="button"
            className="lang-toggle-btn"
            onClick={() => setLang((prev) => (prev === "en" ? "vi" : "en"))}
            aria-label="Toggle language EN/VI"
          >
            <span className={lang === "en" ? "lang-active" : "lang-dim"}>EN</span>
            <span className="lang-sep">/</span>
            <span className={lang === "vi" ? "lang-active" : "lang-dim"}>VI</span>
          </button>
        </div>
      </header>

      <section className="kpi-strip" aria-label="Global BGP Telemetry">
        <article className="kpi-card">
          <span className="kpi-label">{t.kpiTotalTraffic}</span>
          <div className="kpi-value text-cyan">
            {failoverResult.totalTrafficGbps.toLocaleString("en-US")} <small>Gbps</small>
          </div>
          <span className="kpi-meta">
            {8 - drainedPops.length}/8 IXP POPs ACTIVE // AS65001
          </span>
        </article>

        <article className={`kpi-card ${isBlackhole ? "kpi-alert-crimson" : ""}`}>
          <span className="kpi-label">{t.kpiHijackedRatio}</span>
          <div className={`kpi-value ${isBlackhole ? "text-crimson" : "text-emerald"}`}>
            {displayHijackPct.toFixed(1)}
            <small>%</small>
          </div>
          <span className="kpi-meta">
            {isBlackhole
              ? `${hijackResult.hijackedTrafficGbps.toFixed(0)} Gbps -> AS64512`
              : "0 Gbps LOST // 100% CLEAN"}
          </span>
        </article>

        <article className="kpi-card">
          <span className="kpi-label">{t.kpiRpkiPosture}</span>
          <div
            className={`kpi-value kpi-value-sm ${
              isBlackhole
                ? "text-crimson"
                : isShielded
                ? "text-emerald"
                : "text-emerald"
            }`}
          >
            {isBlackhole
              ? hijackResult.globalPosture === "PARTIAL_LEAK_ASPA_REQUIRED"
                ? t.posturePartialLeak
                : t.postureBlackhole
              : isShielded
              ? t.postureShielded
              : t.postureHealthy}
          </div>
          <span className="kpi-meta">
            ROV: {enforceRpkiRov ? "ENFORCED" : "MONITOR"} // ASPA: {enforceAspa ? "ON" : "OFF"}
          </span>
        </article>

        <article className="kpi-card">
          <span className="kpi-label">{t.kpiGlobalRtt}</span>
          <div className="kpi-value text-amber">
            {failoverResult.postFailoverGlobalRttMs.toFixed(2)} <small>ms</small>
          </div>
          <span className="kpi-meta">
            DELTA: {failoverResult.globalRttDeltaMs >= 0 ? "+" : ""}
            {failoverResult.globalRttDeltaMs.toFixed(2)} ms // BASE{" "}
            {failoverResult.baselineGlobalRttMs.toFixed(2)} ms
          </span>
        </article>
      </section>

      <nav className="workbench-tabs" role="tablist" aria-label="NOC Workbench Tabs">
        {(
          [
            ["tab01", t.tab01],
            ["tab02", t.tab02],
            ["tab03", t.tab03],
            ["tab04", t.tab04],
          ] as Array<[WorkbenchTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            className={`tab-btn ${activeTab === id ? "tab-btn-active" : ""}`}
            onClick={() => setActiveTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>

      <main className="workbench-main">
        <Suspense
          fallback={
            <div className="noc-skeleton-box">
              <div className="skeleton-pulse-bar" />
              <span>{t.loadingModule}</span>
            </div>
          }
        >
          {activeTab === "tab01" && (
            <Tab01GlobeShield
              t={t}
              hijackActive={hijackActive}
              enforceRpkiRov={enforceRpkiRov}
              enforceAspa={enforceAspa}
              attackMode={attackMode}
              cameraPreset={cameraPreset}
              drainedPops={drainedPops}
              hijackResult={hijackResult}
              popStates={failoverResult.popStates}
              motionPaused={motionPaused}
              cameraResetToken={cameraResetToken}
              onToggleMotionPaused={() => setMotionPaused((prev) => !prev)}
              onLaunchHijack={handleLaunchHijack}
              onEnforceRpki={handleEnforceRpki}
              onResetNormal={handleResetNormal}
              onToggleAspa={() => setEnforceAspa((v) => !v)}
              onChangeAttackMode={setAttackMode}
              onChangeCamera={setCameraPreset}
            />
          )}

          {activeTab === "tab02" && <Tab02BestPathInspector t={t} />}

          {activeTab === "tab03" && (
            <Tab03AnycastFailover
              t={t}
              drainedPops={drainedPops}
              prepends={prepends}
              trafficMultiplier={trafficMultiplier}
              failoverResult={failoverResult}
              hijackResult={hijackResult}
              hijackActive={hijackActive}
              onToggleDrain={handleToggleDrain}
              onChangePrepend={handleChangePrepend}
              onChangeMultiplier={setTrafficMultiplier}
              onResetAll={handleResetFailover}
            />
          )}

          {activeTab === "tab04" && (
            <Tab04ConfigExport
              t={t}
              drainedPops={drainedPops}
              prepends={prepends}
              enforceRpkiRov={enforceRpkiRov}
              enforceAspa={enforceAspa}
            />
          )}
        </Suspense>
      </main>

      <footer className="noc-footer">
        <span>{t.footerTagline}</span>
      </footer>

      {shortcutsOpen && (
        <aside className="shortcut-popover" role="dialog" aria-label={t.shortcutsTitle}>
          <div className="shortcut-popover-head">
            <span className="shortcut-popover-title">{t.shortcutsTitle}</span>
            <button
              type="button"
              className="shortcut-close-btn"
              onClick={() => setShortcutsOpen(false)}
            >
              {t.shortcutsClose}
            </button>
          </div>
          <div className="shortcut-list">
            <div className="shortcut-row">
              <span>{t.shortcutTabs}</span>
              <kbd className="kbd-chip">1-4</kbd>
            </div>
            <div className="shortcut-row">
              <span>{t.shortcutSpace}</span>
              <kbd className="kbd-chip">Space</kbd>
            </div>
            <div className="shortcut-row">
              <span>{t.shortcutReset}</span>
              <kbd className="kbd-chip">R</kbd>
            </div>
            <div className="shortcut-row">
              <span>{t.shortcutLang}</span>
              <kbd className="kbd-chip">L</kbd>
            </div>
            <div className="shortcut-row">
              <span>{t.shortcutHelp}</span>
              <kbd className="kbd-chip">?</kbd>
            </div>
          </div>
        </aside>
      )}
    </div>
  );
}
