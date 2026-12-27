import { createLineItem, type LineItem, type ModuleLineItemsConfig } from "@/types/modules";

/** Pure edits of the base table's rows, shared by the Shareholder module and the frozen name column. */

const DEFAULT_NAME = { shares: "Shareholder", esop: "ESOP" } as const;
const listKey = (kind: LineItem["type"]) => (kind === "shares" ? "shareholders" : "esopPrograms");

/** First free "Shareholder N" / "ESOP N". */
function nextLabel(kind: LineItem["type"], existing: LineItem[]): string {
  const used = new Set(existing.map((li) => li.label));
  let n = 1;
  while (used.has(`${DEFAULT_NAME[kind]} ${n}`)) n++;
  return `${DEFAULT_NAME[kind]} ${n}`;
}

/** Append a row to `list` (modified in place), named `label` or the next free default name. */
export function addLineItem(
  list: LineItem[],
  others: LineItem[],
  kind: LineItem["type"],
  label = "",
  change = 0
): LineItem {
  const item = createLineItem(kind, label || nextLabel(kind, [...list, ...others]), 0, change);
  list.push(item);
  return item;
}

export function insertRow(config: ModuleLineItemsConfig, kind: LineItem["type"], index: number): ModuleLineItemsConfig {
  const next = [...config[listKey(kind)]];
  const label = nextLabel(kind, [...config.shareholders, ...config.esopPrograms]);
  next.splice(index, 0, createLineItem(kind, label, 0, 0));
  return { ...config, [listKey(kind)]: next };
}

/** The last shareholder can't be removed. */
export function removeRow(config: ModuleLineItemsConfig, kind: LineItem["type"], index: number): ModuleLineItemsConfig {
  if (kind === "shares" && config.shareholders.length <= 1) return config;
  return { ...config, [listKey(kind)]: config[listKey(kind)].filter((_, i) => i !== index) };
}

export function renameRow(
  config: ModuleLineItemsConfig,
  kind: LineItem["type"],
  index: number,
  label: string
): ModuleLineItemsConfig {
  return {
    ...config,
    [listKey(kind)]: config[listKey(kind)].map((item, i) => (i === index ? { ...item, label } : item)),
  };
}
