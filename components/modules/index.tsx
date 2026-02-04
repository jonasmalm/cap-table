"use client";

import type { CanvasModule, ModuleLineItemsConfig } from "@/types/modules";
import { ShareholderModule } from "./ShareholderModule";
import { PricedRoundModule } from "./PricedRoundModule";
import { OptionsPoolModule } from "./OptionsPoolModule";
import { TotalsModule } from "./TotalsModule";

interface ModuleRendererProps {
  module: CanvasModule;
  onUpdate?: (moduleId: string, config: Partial<ModuleLineItemsConfig>) => void;
  previousModule?: CanvasModule | null;
  /** For Totals: the module whose output to display (skips back over other Totals). */
  displaySource?: CanvasModule | null;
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
      return <PricedRoundModule module={module} />;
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
