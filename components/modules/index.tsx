"use client";

import type { CanvasModule, ConnectionSourceType, ModuleConfig } from "@/types/modules";
import { ShareholderModule } from "./ShareholderModule";
import { PricedRoundModule } from "./PricedRoundModule";
import { PricedRoundSettings } from "./PricedRoundSettings";
import { OptionsPoolModule } from "./OptionsPoolModule";
import { OptionsPoolSettings } from "./OptionsPoolSettings";
import { TotalsModule } from "./TotalsModule";
import { StockSplitModule } from "./StockSplitModule";
import { StockSplitSettings } from "./StockSplitSettings";
import { ConvertibleModule } from "./ConvertibleModule";
import { ConvertibleSettings } from "./ConvertibleSettings";
import { SafeSettings } from "./SafeSettings";
import { ConversionModule } from "./ConversionModule";
import { ConversionSettings } from "./ConversionSettings";

export interface ConnectingState {
  /** ID of the module initiating the connection. */
  sourceModuleId: string;
  sourceType: ConnectionSourceType;
  /** For options-pool: index into autoTargets. For the others: always 0. */
  autoTargetIndex: number;
}

interface ModuleRendererProps {
  module: CanvasModule;
  onUpdate?: (moduleId: string, config: ModuleConfig) => void;
  previousModule?: CanvasModule | null;
  /** For Totals: the module whose output to display (skips back over other Totals). */
  displaySource?: CanvasModule | null;
  allModules?: CanvasModule[];
  columnOffset?: number;
}

interface ModuleSettingsRendererProps {
  module: CanvasModule;
  onUpdate?: (moduleId: string, config: ModuleConfig) => void;
  previousModule?: CanvasModule | null;
  allModules?: CanvasModule[];
  onStartConnecting?: (sourceModuleId: string, autoTargetIndex: number, sourceType?: ConnectionSourceType) => void;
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
        allModules={allModules}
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
  if (module.type === "convertible") {
    return (
      <ConvertibleSettings
        module={module}
        onUpdate={onUpdate ?? (() => {})}
        allModules={allModules}
        onStartConnecting={onStartConnecting ?? (() => {})}
        connectingState={connectingState ?? null}
      />
    );
  }
  if (module.type === "safe") {
    return (
      <SafeSettings
        module={module}
        onUpdate={onUpdate ?? (() => {})}
        allModules={allModules}
        onStartConnecting={onStartConnecting ?? (() => {})}
        connectingState={connectingState ?? null}
      />
    );
  }
  if (module.type === "conversion") {
    return (
      <ConversionSettings
        module={module}
        onUpdate={onUpdate ?? (() => {})}
        previousModule={previousModule ?? null}
        allModules={allModules}
        onStartConnecting={onStartConnecting ?? (() => {})}
        connectingState={connectingState ?? null}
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
  columnOffset = 0,
}: ModuleRendererProps) {
  switch (module.type) {
    case "shareholder":
      return (
        <ShareholderModule
          module={module}
          onUpdate={onUpdate ?? (() => {})}
          columnOffset={columnOffset}
        />
      );
    case "priced-round":
      return (
        <PricedRoundModule
          module={module}
          onUpdate={onUpdate ?? (() => {})}
          previousModule={previousModule ?? null}
          allModules={allModules}
          columnOffset={columnOffset}
        />
      );
    case "options-pool":
      return (
        <OptionsPoolModule
          module={module}
          onUpdate={onUpdate ?? (() => {})}
          previousModule={previousModule ?? null}
          allModules={allModules}
          columnOffset={columnOffset}
        />
      );
    case "stock-split":
      return (
        <StockSplitModule
          module={module}
          previousModule={previousModule ?? null}
        />
      );
    case "convertible":
    case "safe":
      return (
        <ConvertibleModule
          module={module}
          onUpdate={onUpdate ?? (() => {})}
          previousModule={previousModule ?? null}
          allModules={allModules}
          columnOffset={columnOffset}
        />
      );
    case "conversion":
      return (
        <ConversionModule
          module={module}
          previousModule={previousModule ?? null}
          allModules={allModules}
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
