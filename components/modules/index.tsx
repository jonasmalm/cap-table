"use client";

import type { CanvasModule, ModuleConfig } from "@/types/modules";
import { ShareholderModule } from "./ShareholderModule";
import { PricedRoundModule } from "./PricedRoundModule";
import { PricedRoundSettings } from "./PricedRoundSettings";
import { OptionsPoolModule } from "./OptionsPoolModule";
import { TotalsModule } from "./TotalsModule";

interface ModuleRendererProps {
  module: CanvasModule;
  onUpdate?: (moduleId: string, config: ModuleConfig) => void;
  previousModule?: CanvasModule | null;
  /** For Totals: the module whose output to display (skips back over other Totals). */
  displaySource?: CanvasModule | null;
}

/** Renders settings above the module card (null for modules with no settings). */
export function ModuleSettingsRenderer({ module, onUpdate, previousModule }: Omit<ModuleRendererProps, "displaySource">) {
  if (module.type === "priced-round") {
    return (
      <PricedRoundSettings
        module={module}
        onUpdate={onUpdate ?? (() => {})}
        previousModule={previousModule ?? null}
      />
    );
  }
  return null;
}

export function ModuleRenderer({ module, onUpdate, previousModule, displaySource }: ModuleRendererProps) {
  switch (module.type) {
    case "shareholder":
      return (
        <ShareholderModule
          module={module}
          onUpdate={onUpdate ?? (() => {})}
        />
      );
    case "priced-round":
      return (
        <PricedRoundModule
          module={module}
          onUpdate={onUpdate ?? (() => {})}
          previousModule={previousModule ?? null}
        />
      );
    case "options-pool":
      return (
        <OptionsPoolModule
          module={module}
          onUpdate={onUpdate ?? (() => {})}
          previousModule={previousModule ?? null}
        />
      );
    case "totals":
      return (
        <TotalsModule
          module={module}
          previousModule={previousModule ?? null}
          displaySource={displaySource ?? previousModule ?? null}
        />
      );
    default:
      return null;
  }
}
