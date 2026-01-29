"use client";

import type { CanvasModule } from "@/types/modules";

interface OptionsPoolModuleProps {
  module: CanvasModule;
}

export function OptionsPoolModule({ module: _module }: OptionsPoolModuleProps) {
  return (
    <div className="rounded-xl border border-zinc-700 bg-zinc-800/80 p-5 shadow-lg min-w-[320px]">
      <h3 className="text-sm font-semibold uppercase tracking-wider text-zinc-400 mb-3">
        Options pool
      </h3>
      <p className="text-zinc-500 text-sm">
        Set pool size and refresh rules. (Coming soon.)
      </p>
    </div>
  );
}
