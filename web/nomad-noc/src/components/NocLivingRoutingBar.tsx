import {
  getNocPhaseSpec,
  NOC_ACTIVITY_PHASES,
  type NocActivityPhaseId,
} from "../engines/nocActivityDirector";

export interface NocLivingRoutingBarProps {
  readonly activePhase: NocActivityPhaseId;
  readonly autoCycle: boolean;
  readonly barLabel: string;
  readonly phaseLabels: Readonly<Record<NocActivityPhaseId, string>>;
  readonly phaseDescriptions: Readonly<Record<NocActivityPhaseId, string>>;
  readonly autoCycleLabel: string;
  readonly autoCycleOnLabel: string;
  readonly onSelectPhase: (phase: NocActivityPhaseId) => void;
  readonly onToggleAutoCycle: () => void;
}

export function NocLivingRoutingBar({
  activePhase,
  autoCycle,
  barLabel,
  phaseLabels,
  phaseDescriptions,
  autoCycleLabel,
  autoCycleOnLabel,
  onSelectPhase,
  onToggleAutoCycle,
}: NocLivingRoutingBarProps) {
  const activeSpec = getNocPhaseSpec(activePhase);

  return (
    <div
      className="noc-director-bar"
      role="toolbar"
      aria-label="Global NOC Living Routing Bar"
      title={phaseDescriptions[activePhase]}
    >
      <span className="director-title-chip">
        <span
          className={`director-live-dot dot-tone-${activeSpec.tone}`}
          aria-hidden="true"
        />
        {barLabel}
      </span>

      <div
        className="director-phase-group"
        role="group"
        aria-label="Living World Choreography Phases"
      >
        {NOC_ACTIVITY_PHASES.map((phaseSpec) => {
          const isActive = activePhase === phaseSpec.id;
          return (
            <button
              key={phaseSpec.id}
              type="button"
              className={`director-phase-btn ${
                isActive ? `director-phase-active tone-${phaseSpec.tone}` : ""
              }`}
              aria-pressed={isActive}
              onClick={() => onSelectPhase(phaseSpec.id)}
            >
              <span
                className={`director-phase-dot dot-tone-${phaseSpec.tone}`}
                aria-hidden="true"
              />
              <span className="director-phase-code">{phaseSpec.code}</span>
              <span className="director-phase-label">{phaseLabels[phaseSpec.id]}</span>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        className={`director-auto-btn ${autoCycle ? "director-auto-active" : ""}`}
        aria-pressed={autoCycle}
        onClick={onToggleAutoCycle}
      >
        <svg
          viewBox="0 0 16 16"
          width="12"
          height="12"
          fill="none"
          aria-hidden="true"
          className="director-auto-icon"
        >
          <path
            d="M12.5 6.5A4.75 4.75 0 0 0 4.3 4.3M3.5 9.5a4.75 4.75 0 0 0 8.2 2.2"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M12.8 3.6v3.1H9.7M3.2 12.4V9.3h3.1"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span>{autoCycle ? autoCycleOnLabel : autoCycleLabel}</span>
      </button>
    </div>
  );
}
