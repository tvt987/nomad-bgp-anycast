import {
  Suspense,
  lazy,
  startTransition,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  BgpWarTable3D,
  type BgpWarTable3DHandle,
  type CameraPreset,
  type StageLightingMode,
} from "./components/BgpWarTable3D";
import { NocLivingRoutingBar } from "./components/NocLivingRoutingBar";
import { simulateAnycastFailover } from "./engine/anycastFailover";
import { simulateBgpHijack } from "./engine/rpkiHijack";
import { GLOBAL_POPS } from "./engine/topology";
import type { HijackAttackMode } from "./engine/types";
import { isEditableEventTarget } from "./engine/wave9Runtime";
import { BgpAudioFoleyEngine } from "./engines/bgpAudioFoley";
import {
  GUIDED_TOUR_STOPS,
  getGuidedTourStop,
} from "./engines/bgpGuidedTour";
import {
  createInitialNocDirectorState,
  getNextNocPhase,
  getNocPhaseSpec,
  selectNocPhase,
  toggleNocAutoCycle,
  type NocActivityPhaseId,
  type NocDirectorState,
} from "./engines/nocActivityDirector";
import { TRANSLATIONS, type Lang } from "./i18n/translations";

const WorkbenchDeep = lazy(() => import("./components/WorkbenchDeep"));
const ProjectDocsDrawer = lazy(() => import("./components/ProjectDocsDrawer"));

export default function App() {
  const [lang, setLang] = useState<Lang>("en");
  const [deepMounted, setDeepMounted] = useState(false);

  const [hijackActive, setHijackActive] = useState(false);
  const [enforceRpkiRov, setEnforceRpkiRov] = useState(true);
  const [enforceAspa, setEnforceAspa] = useState(true);
  const [attackMode, setAttackMode] = useState<HijackAttackMode>("MORE_SPECIFIC_ORIGIN_HIJACK");
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("WAR_TABLE");
  const [lightingMode, setLightingMode] = useState<StageLightingMode>("nocturne");
  const [cutawayActive, setCutawayActive] = useState(false);
  const [selectedPopCode, setSelectedPopCode] = useState<string | null>(null);

  const [drainedPops, setDrainedPops] = useState<string[]>([]);
  const [prepends, setPrepends] = useState<Record<string, number>>({});
  const [trafficMultiplier, setTrafficMultiplier] = useState(1.0);
  const [motionPaused, setMotionPaused] = useState(false);
  const [cameraResetToken, setCameraResetToken] = useState(0);
  const [rpkiSweepToken, setRpkiSweepToken] = useState(0);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);
  const [directorState, setDirectorState] = useState<NocDirectorState>(() =>
    createInitialNocDirectorState("anycast_flow", false)
  );
  const [tourActive, setTourActive] = useState(false);
  const [tourStopIndex, setTourStopIndex] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(false);

  const stageRef = useRef<BgpWarTable3DHandle | null>(null);
  const fpsPillRef = useRef<HTMLSpanElement | null>(null);
  const convergencePillRef = useRef<HTMLSpanElement | null>(null);
  const audioRef = useRef<BgpAudioFoleyEngine | null>(null);

  const t = TRANSLATIONS[lang];

  // Opt-in Procedural Web Audio Foley lifecycle (ZERO AudioContext allocated until user enables sound)
  useEffect(() => {
    const engine = new BgpAudioFoleyEngine({ masterVolume: 0.22 });
    engine.attachLifecycleListeners();
    audioRef.current = engine;
    return () => {
      engine.dispose();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioRef.current?.setSilenceReason("docs", docsOpen);
  }, [docsOpen]);

  // Defer workbench-deep chunk strictly until after initial hero paint (<= 3 T=0 eager chunks)
  useEffect(() => {
    let cancelled = false;
    let timerId: number | null = null;
    const rafId = requestAnimationFrame(() => {
      timerId = window.setTimeout(() => {
        if (!cancelled) {
          startTransition(() => {
            setDeepMounted(true);
          });
        }
      }, 180);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (timerId !== null) clearTimeout(timerId);
    };
  }, []);

  const deferredEnforceRpkiRov = useDeferredValue(enforceRpkiRov);
  const deferredEnforceAspa = useDeferredValue(enforceAspa);
  const deferredAttackMode = useDeferredValue(attackMode);
  const deferredDrainedPops = useDeferredValue(drainedPops);
  const deferredPrepends = useDeferredValue(prepends);
  const deferredTrafficMultiplier = useDeferredValue(trafficMultiplier);

  const hijackResult = useMemo(
    () =>
      simulateBgpHijack({
        enforceRpkiRov: deferredEnforceRpkiRov,
        enforceAspa: deferredEnforceAspa,
        attackMode: deferredAttackMode,
      }),
    [deferredEnforceRpkiRov, deferredEnforceAspa, deferredAttackMode]
  );

  const failoverResult = useMemo(
    () =>
      simulateAnycastFailover({
        drainedPops: deferredDrainedPops,
        asPathPrepends: deferredPrepends,
        globalTrafficMultiplier: deferredTrafficMultiplier,
      }),
    [deferredDrainedPops, deferredPrepends, deferredTrafficMultiplier]
  );

  const applyActivityPhaseSimulation = useCallback(
    (phase: NocActivityPhaseId, options?: { readonly keepTour?: boolean }) => {
      const spec = getNocPhaseSpec(phase);
      startTransition(() => {
        setHijackActive(spec.simulation.hijackActive);
        setEnforceRpkiRov(spec.simulation.enforceRpkiRov);
        setEnforceAspa(spec.simulation.enforceAspa);
        setDrainedPops([...spec.simulation.drainedPops]);
        setPrepends({});
        setTrafficMultiplier(1.0);
        setCutawayActive(false);
        setSelectedPopCode(phase === "hijack_cut" ? "AS64512" : null);
        if (!options?.keepTour) {
          setCameraPreset("WAR_TABLE");
        }
        if (spec.simulation.triggerRpkiSweep) {
          setRpkiSweepToken((prev) => prev + 1);
        }
      });
      audioRef.current?.playPhaseTransition(phase);
    },
    []
  );

  const handleToggleSound = useCallback(() => {
    const engine = audioRef.current;
    if (!engine) return;
    const next = engine.toggle();
    setSoundEnabled(next);
  }, []);

  const handleToggleTour = useCallback(() => {
    setTourActive((prev) => {
      const next = !prev;
      if (next) {
        const stop0 = getGuidedTourStop(0);
        setTourStopIndex(0);
        setMotionPaused(false);
        setCutawayActive(false);
        setDirectorState((d) => selectNocPhase(d, stop0.phase, { disableAutoCycle: true }));
        applyActivityPhaseSimulation(stop0.phase, { keepTour: true });
        audioRef.current?.playTourStopCue(0);
      }
      return next;
    });
  }, [applyActivityPhaseSimulation]);

  const handleStepNextTourStop = useCallback(() => {
    const nextIndex = (tourStopIndex + 1) % GUIDED_TOUR_STOPS.length;
    const stop = getGuidedTourStop(nextIndex);
    setTourActive(true);
    setTourStopIndex(nextIndex);
    setDirectorState((d) => selectNocPhase(d, stop.phase, { disableAutoCycle: true }));
    applyActivityPhaseSimulation(stop.phase, { keepTour: true });
    audioRef.current?.playTourStopCue(nextIndex);
  }, [tourStopIndex, applyActivityPhaseSimulation]);

  const handleTourStopChange = useCallback(
    (nextIndex: number) => {
      const stop = getGuidedTourStop(nextIndex);
      setTourStopIndex(nextIndex);
      setDirectorState((d) => selectNocPhase(d, stop.phase, { disableAutoCycle: true }));
      applyActivityPhaseSimulation(stop.phase, { keepTour: true });
      audioRef.current?.playTourStopCue(nextIndex);
    },
    [applyActivityPhaseSimulation]
  );

  const handleCancelTour = useCallback(() => {
    setTourActive(false);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isEditableEventTarget(e.target)) return;
      if (docsOpen) {
        if (e.key === "Escape") {
          setDocsOpen(false);
        }
        return;
      }
      if (e.key === " " || e.code === "Space") {
        e.preventDefault();
        setMotionPaused((prev) => !prev);
      } else if (e.key === "r" || e.key === "R") {
        setTourActive(false);
        setCameraPreset("WAR_TABLE");
        setCameraResetToken((prev) => prev + 1);
      } else if (e.key === "l" || e.key === "L") {
        setLang((prev) => (prev === "en" ? "vi" : "en"));
      } else if (e.key === "c" || e.key === "C") {
        setTourActive(false);
        setCutawayActive((prev) => !prev);
      } else if (e.key === "d" || e.key === "D") {
        setLightingMode((prev) => (prev === "nocturne" ? "daylight" : "nocturne"));
      } else if (e.key === "t" || e.key === "T") {
        handleToggleTour();
      } else if (e.key === "m" || e.key === "M") {
        handleToggleSound();
      } else if (e.key === "?") {
        setShortcutsOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setShortcutsOpen(false);
        setTourActive(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [docsOpen, handleToggleTour, handleToggleSound]);

  const handleSelectActivityPhase = (phase: NocActivityPhaseId) => {
    setDirectorState((prev) => selectNocPhase(prev, phase, { disableAutoCycle: true }));
    applyActivityPhaseSimulation(phase, { keepTour: tourActive });
  };

  const handleToggleAutoCycle = () => {
    setTourActive(false);
    setDirectorState((prev) => toggleNocAutoCycle(prev));
  };

  useEffect(() => {
    if (!directorState.autoCycle || motionPaused || tourActive) return;
    const spec = getNocPhaseSpec(directorState.activePhase);
    const timerId = window.setTimeout(() => {
      const nextPhase = getNextNocPhase(directorState.activePhase);
      setDirectorState((prev) => selectNocPhase(prev, nextPhase));
      applyActivityPhaseSimulation(nextPhase);
    }, Math.round(spec.durationSec * 1000));
    return () => window.clearTimeout(timerId);
  }, [directorState.autoCycle, directorState.activePhase, motionPaused, tourActive, applyActivityPhaseSimulation]);

  const handleInjectHijack = () => {
    setDirectorState((prev) => selectNocPhase(prev, "hijack_cut", { disableAutoCycle: true }));
    startTransition(() => {
      setHijackActive(true);
      setEnforceRpkiRov(false);
      setEnforceAspa(false);
      setCutawayActive(false);
      setSelectedPopCode("AS64512");
      if (!tourActive) setCameraPreset("WAR_TABLE");
    });
    audioRef.current?.playHijackAlertChime();
  };

  const handleEnforceRpki = () => {
    setDirectorState((prev) => selectNocPhase(prev, "rpki_valid", { disableAutoCycle: true }));
    startTransition(() => {
      setEnforceRpkiRov(true);
      setEnforceAspa(true);
      setRpkiSweepToken((prev) => prev + 1);
      if (!tourActive) setCameraPreset("WAR_TABLE");
    });
    audioRef.current?.playRpkiValidationSweep();
  };

  const handleRestoreClean = () => {
    setDirectorState((prev) => selectNocPhase(prev, "anycast_flow", { disableAutoCycle: true }));
    startTransition(() => {
      setHijackActive(false);
      setEnforceRpkiRov(true);
      setEnforceAspa(true);
      setDrainedPops([]);
      setPrepends({});
      setTrafficMultiplier(1.0);
      setSelectedPopCode(null);
      setCutawayActive(false);
      if (!tourActive) setCameraPreset("WAR_TABLE");
    });
    audioRef.current?.playFailoverConvergenceChime();
  };

  const handleToggleDrain = (popCode: string) => {
    setSelectedPopCode(popCode);
    startTransition(() => {
      setDrainedPops((prev) => {
        if (prev.includes(popCode)) {
          return prev.filter((p) => p !== popCode);
        }
        if (prev.length >= 7) {
          return prev;
        }
        return [...prev, popCode];
      });
    });
    audioRef.current?.playBgpUpdatePing("amber");
  };

  const handleClickRogueVortex = () => {
    if (!hijackActive) {
      handleInjectHijack();
    } else if (hijackResult.hijackedPercent > 0) {
      handleEnforceRpki();
    } else {
      handleInjectHijack();
    }
  };

  const handleToggleCutaway = () => {
    setTourActive(false);
    setCutawayActive((prev) => {
      const next = !prev;
      if (next) {
        setCameraPreset("HIJACK_MACRO");
      }
      return next;
    });
  };

  const handleToggleLighting = () => {
    setLightingMode((prev) => (prev === "nocturne" ? "daylight" : "nocturne"));
  };

  const handleChangePrepend = (popCode: string, count: number) => {
    startTransition(() => {
      setPrepends((prev) => ({ ...prev, [popCode]: count }));
    });
  };

  const handleChangeTrafficMultiplier = (val: number) => {
    startTransition(() => {
      setTrafficMultiplier(val);
    });
  };

  const handleResetFailover = () => {
    startTransition(() => {
      setDrainedPops([]);
      setPrepends({});
      setTrafficMultiplier(1.0);
    });
    audioRef.current?.playFailoverConvergenceChime();
  };

  const scrollToSection = (sectionId: string) => {
    startTransition(() => {
      setDeepMounted(true);
    });
    window.setTimeout(() => {
      const el = document.getElementById(sectionId);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 60);
  };

  const activeTourStop = getGuidedTourStop(tourStopIndex);
  const activeTourLabel = t[activeTourStop.labelKey];

  const isBlackhole = hijackActive && hijackResult.hijackedPercent > 0;
  const isShielded = hijackActive && hijackResult.hijackedPercent === 0;
  const displayHijackPct = hijackActive ? hijackResult.hijackedPercent : 0.0;
  const convergenceDisplay = isBlackhole
    ? "LEAK"
    : directorState.activePhase === "bgp_reroute"
    ? "78.4ms"
    : hijackActive
    ? `${hijackResult.healingTimeMs.toFixed(1)}ms`
    : drainedPops.length > 0
    ? "349ms"
    : "14.2ms";

  const phaseLabels: Readonly<Record<NocActivityPhaseId, string>> = {
    anycast_flow: t.phaseAnycastFlow,
    hijack_cut: t.phaseHijackCut,
    bgp_reroute: t.phaseBgpReroute,
    rpki_valid: t.phaseRpkiValid,
  };

  const phaseDescriptions: Readonly<Record<NocActivityPhaseId, string>> = {
    anycast_flow: t.phaseAnycastFlowDesc,
    hijack_cut: t.phaseHijackCutDesc,
    bgp_reroute: t.phaseBgpRerouteDesc,
    rpki_valid: t.phaseRpkiValidDesc,
  };

  return (
    <div className="noc-shell" data-lighting={lightingMode}>
      <header className="noc-masthead">
        <div className="brand-block">
          <div className="brand-emblem" aria-hidden="true">
            <svg viewBox="0 0 36 36" width="28" height="28" fill="none">
              <path
                d="M5 24C10 13 26 13 31 24"
                stroke="#f59e0b"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              <path
                d="M8 27C13 18 23 18 28 27"
                stroke="#38bdf8"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <circle cx="18" cy="14" r="3" fill="#10b981" />
              <circle cx="9" cy="21" r="2.1" fill="#f59e0b" />
              <circle cx="27" cy="21" r="2.1" fill="#f59e0b" />
            </svg>
          </div>
          <div className="brand-text-col">
            <div className="brand-title-row">
              <h1 className="brand-title">{t.brandTitle}</h1>
              <span className="header-pill pill-emerald">{t.badgeTwin}</span>
              <span className="header-pill pill-amber">{t.badgeRfc}</span>
            </div>
            <p className="brand-subtitle">{t.brandSubtitle}</p>
          </div>
        </div>

        <nav className="masthead-actions" aria-label="NOC Primary Controls">
          <button
            type="button"
            className={`mast-btn ${lightingMode === "daylight" ? "mast-btn-active" : ""}`}
            onClick={handleToggleLighting}
          >
            {lightingMode === "nocturne" ? t.btnLightingDay : t.btnLightingNight}
          </button>

          <button
            type="button"
            className={`mast-btn ${cutawayActive ? "mast-btn-amber" : ""}`}
            onClick={handleToggleCutaway}
          >
            {cutawayActive ? t.btnCutawayOn : t.btnCutawayOff}
          </button>

          <div className="mast-nav-group">
            <button type="button" className="mast-jump" onClick={() => scrollToSection("rpki-aspa")}>
              {t.navRpki}
            </button>
            <button type="button" className="mast-jump" onClick={() => scrollToSection("rfc4271")}>
              {t.navRfc4271}
            </button>
            <button type="button" className="mast-jump" onClick={() => scrollToSection("failover")}>
              {t.navFailover}
            </button>
            <button type="button" className="mast-jump" onClick={() => scrollToSection("export")}>
              {t.navExport}
            </button>
          </div>

          <button
            type="button"
            data-testid="project-docs-launcher"
            className={`mast-btn mast-btn-docs ${docsOpen ? "mast-btn-active" : ""}`}
            onClick={() => {
              setShortcutsOpen(false);
              setDocsOpen(true);
            }}
            aria-haspopup="dialog"
            aria-expanded={docsOpen}
          >
            <svg viewBox="0 0 16 16" width="13" height="13" fill="none" aria-hidden="true">
              <path
                d="M3 2.5h7.2L13 5.3v8.2H3V2.5Z"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
              <path
                d="M5.5 7.2h5M5.5 10h5"
                stroke="currentColor"
                strokeWidth="1.3"
                strokeLinecap="round"
              />
            </svg>
            <span>{t.btnDocs}</span>
          </button>

          <button
            type="button"
            className={`mast-btn ${shortcutsOpen ? "mast-btn-active" : ""}`}
            onClick={() => setShortcutsOpen((prev) => !prev)}
            aria-expanded={shortcutsOpen}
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
        </nav>
      </header>

      <section className="hero-theater-grid" aria-label="3D Curved NORAD BGP War-Table Theater">
        <div className="wartable-stage-panel">
          <BgpWarTable3D
            ref={stageRef}
            hijackActive={hijackActive}
            enforceRpkiRov={enforceRpkiRov}
            enforceAspa={enforceAspa}
            drainedPops={drainedPops}
            prepends={prepends}
            cameraPreset={cameraPreset}
            lightingMode={lightingMode}
            cutawayActive={cutawayActive}
            selectedPopCode={selectedPopCode}
            hijackResult={hijackResult}
            popStates={failoverResult.popStates}
            motionPaused={motionPaused}
            cameraResetToken={cameraResetToken}
            rpkiSweepToken={rpkiSweepToken}
            activityPhase={directorState.activePhase}
            tourActive={tourActive}
            tourStopIndex={tourStopIndex}
            fpsPillRef={fpsPillRef}
            convergencePillRef={convergencePillRef}
            onClickPopTower={handleToggleDrain}
            onClickRogueVortex={handleClickRogueVortex}
            onTourStopChange={handleTourStopChange}
            onCancelTour={handleCancelTour}
          />

          <div className="stage-hud-top">
            <span
              className={`hud-pill ${
                isBlackhole
                  ? "hud-pill-crimson"
                  : isShielded
                  ? "hud-pill-emerald"
                  : "hud-pill-amber"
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
            <span ref={convergencePillRef} className="hud-pill hud-pill-dark">
              CONV: 14.2ms · NOMINAL
            </span>
            {tourActive && (
              <span className="hud-pill hud-pill-tour" data-testid="guided-tour-banner">
                <span className="tour-live-dot" aria-hidden="true" />
                <span className="tour-banner-text">{activeTourLabel}</span>
                <button
                  type="button"
                  className="tour-next-chip"
                  onClick={handleStepNextTourStop}
                >
                  {t.tourNextStopLabel}
                </button>
              </span>
            )}
            <span
              ref={fpsPillRef}
              className="hud-pill hud-pill-fps"
              aria-label="Live Unified Frame Rate"
            >
              60 FPS · 2.0ms | SW
            </span>
          </div>

          <div className="stage-hud-bottom">
            <NocLivingRoutingBar
              activePhase={directorState.activePhase}
              autoCycle={directorState.autoCycle}
              barLabel={t.directorBarLabel}
              phaseLabels={phaseLabels}
              phaseDescriptions={phaseDescriptions}
              autoCycleLabel={t.directorAutoCycle}
              autoCycleOnLabel={t.directorAutoCycleOn}
              onSelectPhase={handleSelectActivityPhase}
              onToggleAutoCycle={handleToggleAutoCycle}
            />

            <div className="stage-hud-controls-row">
              <div className="camera-btn-group" role="group" aria-label="Camera Presets">
                {(
                  [
                    ["WAR_TABLE", t.camWarTable],
                    ["HIJACK_MACRO", t.camHijackMacro],
                    ["PACIFIC_EU_RIM", t.camPacificEu],
                    ["TOP_DOWN", t.camTopDown],
                  ] as const
                ).map(([preset, label]) => (
                  <button
                    key={preset}
                    type="button"
                    className={`cam-btn ${!tourActive && cameraPreset === preset ? "cam-btn-active" : ""}`}
                    onClick={() => {
                      setTourActive(false);
                      setCameraPreset(preset);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="tour-audio-group" role="group" aria-label="Guided Tour and Audio Foley">
                <button
                  type="button"
                  data-testid="guided-tour-toggle"
                  className={`cam-btn cam-btn-icon ${tourActive ? "cam-btn-tour-active" : ""}`}
                  aria-pressed={tourActive}
                  onClick={handleToggleTour}
                >
                  <svg viewBox="0 0 16 16" width="12" height="12" fill="none" aria-hidden="true">
                    <circle cx="8" cy="8" r="5.6" stroke="currentColor" strokeWidth="1.4" />
                    <path
                      d="M6.6 5.4L11 8L6.6 10.6V5.4Z"
                      fill="currentColor"
                    />
                  </svg>
                  <span>
                    {tourActive
                      ? `${t.btnTourActive} ${tourStopIndex + 1}/${GUIDED_TOUR_STOPS.length}`
                      : t.btnTourStart}
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="noc-audio-toggle"
                  className={`cam-btn cam-btn-icon ${soundEnabled ? "cam-btn-sound-active" : ""}`}
                  aria-pressed={soundEnabled}
                  onClick={handleToggleSound}
                >
                  {soundEnabled ? (
                    <svg viewBox="0 0 16 16" width="12" height="12" fill="none" aria-hidden="true">
                      <path
                        d="M2.5 6.2H5.2L8.4 3.5V12.5L5.2 9.8H2.5V6.2Z"
                        fill="currentColor"
                      />
                      <path
                        d="M10.7 5.5C11.5 6.3 11.9 7.1 11.9 8C11.9 8.9 11.5 9.7 10.7 10.5M12.6 3.8C13.8 5 14.4 6.4 14.4 8C14.4 9.6 13.8 11 12.6 12.2"
                        stroke="currentColor"
                        strokeWidth="1.4"
                        strokeLinecap="round"
                      />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 16 16" width="12" height="12" fill="none" aria-hidden="true">
                      <path
                        d="M2.5 6.2H5.2L8.4 3.5V12.5L5.2 9.8H2.5V6.2Z"
                        fill="currentColor"
                      />
                      <path
                        d="M10.8 6L14 10M14 6L10.8 10"
                        stroke="currentColor"
                        strokeWidth="1.4"
                        strokeLinecap="round"
                      />
                    </svg>
                  )}
                  <span>{soundEnabled ? t.btnSoundOn : t.btnSoundOff}</span>
                </button>
              </div>

              <div className="zoom-btn-group" role="group" aria-label="Viewport Zoom Controls">
                <button
                  type="button"
                  className="cam-btn"
                  onClick={() => stageRef.current?.zoomBy(-0.14)}
                  aria-label="Zoom In"
                  title="Zoom In (+)"
                >
                  +
                </button>
                <button
                  type="button"
                  className="cam-btn"
                  onClick={() => stageRef.current?.zoomBy(0.14)}
                  aria-label="Zoom Out"
                  title="Zoom Out (-)"
                >
                  -
                </button>
                <button
                  type="button"
                  className="cam-btn"
                  onClick={() => {
                    setTourActive(false);
                    setCameraPreset("WAR_TABLE");
                    setCameraResetToken((prev) => prev + 1);
                    stageRef.current?.resetCamera();
                  }}
                >
                  {t.resetCam}
                </button>
                <button
                  type="button"
                  className={`cam-btn ${motionPaused ? "cam-btn-active" : ""}`}
                  onClick={() => setMotionPaused((prev) => !prev)}
                >
                  {motionPaused ? t.motionResume : t.motionPause}
                </button>
                <span className="zoom-hint-chip">{t.zoomHint}</span>
              </div>
            </div>
          </div>
        </div>

        <aside className="warroom-rail" aria-label="RPKI Hijack War Room Controls">
          <div className="rail-head-row">
            <h2 className="rail-title">{t.railTitle}</h2>
            <span className={`mono-chip ${isBlackhole ? "chip-crimson" : "chip-emerald"}`}>
              {isBlackhole ? "ALERT" : "AS65001"}
            </span>
          </div>

          <div className="rail-kpi-grid">
            <div className="rail-kpi">
              <span className="rail-kpi-lbl">{t.kpiIngress}</span>
              <strong className="rail-kpi-val text-cyan">
                {failoverResult.totalTrafficGbps.toFixed(0)}G
              </strong>
              <span className="rail-kpi-sub">{8 - drainedPops.length}/8 IXP</span>
            </div>
            <div className={`rail-kpi ${isBlackhole ? "rail-kpi-alert" : ""}`}>
              <span className="rail-kpi-lbl">{t.kpiHijacked}</span>
              <strong className={`rail-kpi-val ${isBlackhole ? "text-crimson" : "text-emerald"}`}>
                {displayHijackPct.toFixed(1)}%
              </strong>
              <span className="rail-kpi-sub">
                {isBlackhole ? `${hijackResult.hijackedTrafficGbps.toFixed(0)}G LEAK` : "0G LOST"}
              </span>
            </div>
            <div className="rail-kpi">
              <span className="rail-kpi-lbl">{t.kpiGlobalRtt}</span>
              <strong className="rail-kpi-val text-amber">
                {failoverResult.postFailoverGlobalRttMs.toFixed(2)}ms
              </strong>
              <span className="rail-kpi-sub">
                {failoverResult.globalRttDeltaMs >= 0 ? "+" : ""}
                {failoverResult.globalRttDeltaMs.toFixed(2)}ms
              </span>
            </div>
            <div className="rail-kpi">
              <span className="rail-kpi-lbl">{t.kpiConvergence}</span>
              <strong className={`rail-kpi-val ${isBlackhole ? "text-crimson" : "text-emerald"}`}>
                {convergenceDisplay}
              </strong>
              <span className="rail-kpi-sub">
                {enforceRpkiRov ? "ROV ON" : "ROV OFF"}
              </span>
            </div>
          </div>

          <div className="action-stack">
            <button
              type="button"
              className={`cta-btn cta-crimson ${isBlackhole ? "cta-pulsing" : ""}`}
              onClick={handleInjectHijack}
            >
              {t.btnInjectHijack}
            </button>
            <button
              type="button"
              className={`cta-btn cta-emerald ${enforceRpkiRov && enforceAspa ? "cta-engaged" : ""}`}
              onClick={handleEnforceRpki}
            >
              {t.btnEnforceRpki}
            </button>
            <button type="button" className="cta-btn cta-ghost" onClick={handleRestoreClean}>
              {t.btnRestoreClean}
            </button>
          </div>

          <div className="rail-block">
            <span className="field-label">{t.attackVectorLabel}</span>
            <div className="seg-two-col">
              <button
                type="button"
                className={`seg-btn ${attackMode === "MORE_SPECIFIC_ORIGIN_HIJACK" ? "seg-active" : ""}`}
                onClick={() => startTransition(() => setAttackMode("MORE_SPECIFIC_ORIGIN_HIJACK"))}
              >
                {t.attackModeOrigin}
              </button>
              <button
                type="button"
                className={`seg-btn ${attackMode === "FORGED_ORIGIN_PATH_LEAK" ? "seg-active" : ""}`}
                onClick={() => startTransition(() => setAttackMode("FORGED_ORIGIN_PATH_LEAK"))}
              >
                {t.attackModeForged}
              </button>
            </div>
          </div>

          <div className="rail-toggles">
            <label className="switch-row">
              <span>{t.toggleRov}</span>
              <input
                type="checkbox"
                checked={enforceRpkiRov}
                onChange={() => startTransition(() => setEnforceRpkiRov((v) => !v))}
              />
            </label>
            <label className="switch-row">
              <span>{t.toggleAspa}</span>
              <input
                type="checkbox"
                checked={enforceAspa}
                onChange={() => startTransition(() => setEnforceAspa((v) => !v))}
              />
            </label>
          </div>

          <div className="rov-compact-box">
            <div className="diag-line">
              <span>ROA CHECK (203.0.113.0/24)</span>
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
            <div className="diag-line">
              <span>ASPA PATH (AS64512)</span>
              <strong
                className={
                  hijackResult.rogueAspaVerification.isValid ? "text-emerald" : "text-amber"
                }
              >
                {hijackResult.rogueAspaVerification.isValid ? "VALID" : "INVALID_ASPA"}
              </strong>
            </div>
          </div>

          <div className="rail-block">
            <span className="field-label">{t.popDrainStripLabel}</span>
            <div className="pop-chip-grid">
              {GLOBAL_POPS.map((pop) => {
                const isDrained = drainedPops.includes(pop.code);
                const isSelected = selectedPopCode === pop.code;
                return (
                  <button
                    key={pop.code}
                    type="button"
                    className={`pop-chip-btn ${
                      isDrained
                        ? "pop-chip-drained"
                        : isSelected
                        ? "pop-chip-selected"
                        : ""
                    }`}
                    onClick={() => handleToggleDrain(pop.code)}
                  >
                    {pop.code}
                  </button>
                );
              })}
            </div>
          </div>
        </aside>
      </section>

      <main className="workbench-main">
        {deepMounted ? (
          <Suspense
            fallback={
              <div className="noc-skeleton-box">
                <span>{t.loadingModule}</span>
              </div>
            }
          >
            <WorkbenchDeep
              t={t}
              hijackActive={hijackActive}
              enforceRpkiRov={enforceRpkiRov}
              enforceAspa={enforceAspa}
              drainedPops={drainedPops}
              prepends={prepends}
              trafficMultiplier={trafficMultiplier}
              hijackResult={hijackResult}
              failoverResult={failoverResult}
              onToggleDrain={handleToggleDrain}
              onChangePrepend={handleChangePrepend}
              onChangeMultiplier={handleChangeTrafficMultiplier}
              onResetFailover={handleResetFailover}
              onCaptureStagePng={() => stageRef.current?.capturePng() ?? ""}
            />
          </Suspense>
        ) : (
          <div className="noc-skeleton-box">
            <span>{t.loadingModule}</span>
          </div>
        )}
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
              <span>{t.shortcutSpace}</span>
              <kbd className="kbd-chip">Space</kbd>
            </div>
            <div className="shortcut-row">
              <span>{t.shortcutTour}</span>
              <kbd className="kbd-chip">T</kbd>
            </div>
            <div className="shortcut-row">
              <span>{t.shortcutSound}</span>
              <kbd className="kbd-chip">M</kbd>
            </div>
            <div className="shortcut-row">
              <span>{t.shortcutReset}</span>
              <kbd className="kbd-chip">R</kbd>
            </div>
            <div className="shortcut-row">
              <span>{t.shortcutCutaway}</span>
              <kbd className="kbd-chip">C</kbd>
            </div>
            <div className="shortcut-row">
              <span>{t.shortcutLighting}</span>
              <kbd className="kbd-chip">D</kbd>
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
      {docsOpen && (
        <Suspense fallback={null}>
          <ProjectDocsDrawer
            open={docsOpen}
            onClose={() => setDocsOpen(false)}
            lang={lang}
            lightingMode={lightingMode}
          />
        </Suspense>
      )}
    </div>
  );
}
