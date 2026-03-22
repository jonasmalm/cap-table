"use client";

import type { CanvasModule, ModuleConfig } from "@/types/modules";
import { ShareholderModule } from "./ShareholderModule";
import { PricedRoundModule } from "./PricedRoundModule";
import { PricedRoundSettings } from "./PricedRoundSettings";
import { OptionsPoolModule } from "./OptionsPoolModule";
import { OptionsPoolSettings } from "./OptionsPoolSettings";
import { TotalsModule } from "./TotalsModule";
import { StockSplitModule } from "./StockSplitModule";
import { StockSplitSettings } from "./StockSplitSettings";

export interface ConnectingState {
  esopModuleId: string;
  autoTargetIndex: number;
}

interface ModuleRendererProps {
  module: CanvasModule;
  onUpdate?: (moduleId: string, config: ModuleConfig) => void;
  previousModule?: CanvasModule | null;
  /** For Totals: the module whose output to display (skips back over other Totals). */
  displaySource?: CanvasModule | null;
  allModules?: CanvasModule[];
}

interface ModuleSettingsRendererProps {
  module: CanvasModule;
  onUpdate?: (moduleId: string, config: ModuleConfig) => void;
  previousModule?: CanvasModule | null;
  allModules?: CanvasModule[];
  onStartConnecting?: (esopModuleId: string, autoTargetIndex: number) => void;
  connectingState?: ConnectingState | null;
}

/** Renders settings above the module card (null for modules with no settings). */
export function ModuleSettingsRenderer({
  module,
  onUpdate,
  previousModule,
  allModules = [],
  onStartConnecting,
  connectingState,
}: ModuleSettingsRendererProps) {
  if (module.type === "priced-round") {
    return (
      <PricedRoundSettings
        module={module}
        onUpdate={onUpdate ?? (() => {})}
        previousModule={previousModule ?? null}
      />
    );
  }
  if (module.type === "options-pool") {
    return (
      <OptionsPoolSettings
        module={module}
        onUpdate={onUpdate ?? (() => {})}
        previousModule={previousModule ?? null}
        allModules={allModules}
        onStartConnecting={onStartConnecting ?? (() => {})}
        connectingState={connectingState ?? null}
      />
    );
  }
  if (module.type === "stock-split") {
    return (
      <StockSplitSettings
        module={module}
        onUpdate={onUpdate ?? (() => {})}
      />
    );
  }
  return null;
}

export function ModuleRenderer({
  module,
  onUpdate,
  previousModule,
  displaySource,
  allModules = [],
}: ModuleRendererProps) {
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
          allModules={allModules}
        />
      );
    case "stock-split":
      return (
        <StockSplitModule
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
