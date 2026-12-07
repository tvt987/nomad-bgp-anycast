import { startTransition, useDeferredValue, useMemo, useState } from "react";
import { exportRouterConfigs } from "../engine/configExport";
import type { TranslationDict } from "../i18n/translations";

interface Tab04ConfigExportProps {
  t: TranslationDict;
  drainedPops: string[];
  prepends: Record<string, number>;
  enforceRpkiRov: boolean;
  enforceAspa: boolean;
}

type ArtifactKind = "frr" | "bird2" | "roa";

export default function Tab04ConfigExport({
  t,
  drainedPops,
  prepends,
  enforceRpkiRov,
  enforceAspa,
}: Tab04ConfigExportProps) {
  const [selected, setSelected] = useState<ArtifactKind>("frr");
  const [copiedKey, setCopiedKey] = useState<ArtifactKind | null>(null);

  const deferredDrainedPops = useDeferredValue(drainedPops);
  const deferredPrepends = useDeferredValue(prepends);
  const deferredEnforceRpkiRov = useDeferredValue(enforceRpkiRov);
  const deferredEnforceAspa = useDeferredValue(enforceAspa);

  const exported = useMemo(
    () =>
      exportRouterConfigs({
        drainedPops: deferredDrainedPops,
        asPathPrepends: deferredPrepends,
        enforceRpkiRov: deferredEnforceRpkiRov,
        enforceAspa: deferredEnforceAspa,
      }),
    [deferredDrainedPops, deferredPrepends, deferredEnforceRpkiRov, deferredEnforceAspa]
  );

  const activeContent =
    selected === "frr"
      ? exported.frrBgpdConf
      : selected === "bird2"
      ? exported.bird2Conf
      : exported.roaJson;

  const activeFilename =
    selected === "frr" ? "bgpd.conf" : selected === "bird2" ? "bird.conf" : "rpki-roa-vrp.json";

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeContent);
      setCopiedKey(selected);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setCopiedKey(null);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([activeContent], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = activeFilename;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="tab-stack">
      <section className="panel-card">
        <div className="panel-header-row wrap-row">
          <div>
            <h2 className="panel-title">{t.expTitle}</h2>
            <p className="panel-subtitle">{t.expSubtitle}</p>
          </div>
          <div className="export-action-row">
            <button type="button" className="chip-btn chip-btn-emerald" onClick={handleCopy}>
              {copiedKey === selected ? t.expCopied : t.expCopy}
            </button>
            <button type="button" className="chip-btn" onClick={handleDownload}>
              {t.expDownload} ({activeFilename})
            </button>
          </div>
        </div>

        <div className="sync-status-strip">
          <span>{t.expSyncNote}</span>
          <span className="mono-strong text-cyan">
            DRAINED: {drainedPops.length > 0 ? drainedPops.join(", ") : "NONE"} // ROV:{" "}
            {enforceRpkiRov ? "ENFORCED" : "AUDIT"} // ASPA: {enforceAspa ? "ENFORCED" : "OFF"}
          </span>
        </div>

        <div className="artifact-tabs" role="tablist" aria-label="Configuration Format">
          <button
            type="button"
            role="tab"
            aria-selected={selected === "frr"}
            className={`artifact-tab ${selected === "frr" ? "artifact-tab-active" : ""}`}
            onClick={() => startTransition(() => setSelected("frr"))}
          >
            FRRouting 10.x (bgpd.conf)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={selected === "bird2"}
            className={`artifact-tab ${selected === "bird2" ? "artifact-tab-active" : ""}`}
            onClick={() => startTransition(() => setSelected("bird2"))}
          >
            BIRD 2.15 (bird.conf)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={selected === "roa"}
            className={`artifact-tab ${selected === "roa" ? "artifact-tab-active" : ""}`}
            onClick={() => startTransition(() => setSelected("roa"))}
          >
            RPKI ROA + ASPA (JSON)
          </button>
        </div>

        <div className="code-terminal-shell">
          <div className="code-terminal-bar">
            <span className="mono-strong text-cyan">{activeFilename}</span>
            <span className="mono-dim">{activeContent.split("\n").length} LINES</span>
          </div>
          <pre className="code-pre">
            <code>{activeContent}</code>
          </pre>
        </div>
      </section>
    </div>
  );
}
