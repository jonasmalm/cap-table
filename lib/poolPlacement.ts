/**
 * Finds option pools between a convertible with a cap or floor and its Conversion.
 *
 * There, the new options count when the cap and floor prices are set, so they don't dilute the convertible
 * investors. If the options are part of the round, they usually should, and New Options goes after
 * the Conversion. Options from before the convertible are part of the existing pool.
 *
 * YC's old SAFE with a pre-money cap counts the round's options wherever they are, so for that one the
 * order makes no difference.
 *
 * Without a cap or floor the order makes no difference, as the price follows the round's. This looks
 * at the terms, not at what decides the price right now, so the answer doesn't come and go as
 * valuations are edited.
 */
import type { CanvasModule } from "@/types/modules";
import { getConnectedConvertibles } from "@/components/modules/ConversionModule";

export function isPoolMisplaced(pool: CanvasModule, modules: CanvasModule[]): boolean {
  if (!pool.config?.esopPrograms?.some((e) => e.change > 0)) return false;

  const poolIndex = modules.findIndex((m) => m.id === pool.id);
  const earlierIds = new Set(modules.slice(0, poolIndex).map((m) => m.id));
  const shareholderIds = new Set((modules[0]?.config?.shareholders ?? []).map((s) => s.id));

  return modules
    .slice(poolIndex + 1)
    .filter((m) => m.type === "conversion")
    .flatMap((m) => getConnectedConvertibles(m.id, modules))
    .some(
      (c) =>
        earlierIds.has(c.moduleId) &&
        ((c.capType !== "uncapped" && c.capValue > 0 && !c.capIncludesNewOptions) || (c.hasFloor && c.floorValue > 0)) &&
        c.investorConfigs.some((ic) => ic.investment > 0 && shareholderIds.has(ic.id))
    );
}
