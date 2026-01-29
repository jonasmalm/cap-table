"use client";

import type { CanvasModule } from "@/types/modules";

interface PricedRoundModuleProps {
  module: CanvasModule;
}

export function PricedRoundModule({ module: _module }: PricedRoundModuleProps) {
  return (
    <div className="rounded-xl border border-zinc-700 bg-zinc-800/80 p-5 shadow-lg min-w-[320px]">
      <h3 className="text-sm font-semibold uppercase tracking-wider text-zinc-400 mb-3">
        Priced round
      </h3>
      <p className="text-zinc-500 text-sm">
        Configure round name, pre-money valuation, amount raised, and investors. (Coming soon.)
      </p>
    </div>
  );
}
