/**
 * Finds mistakes in a .captable file that the app would open without complaint. For problems with
 * the table itself, such as a round that isn't possible, see lib/diagnostics.ts.
 */
import { captableSchema, type CaptableFile } from "@/lib/captableSchema";

export interface FileCheck {
  /** The app would show something else than what the file says. */
  errors: string[];
  /** Allowed, but probably not what was meant. */
  warnings: string[];
}

type Module = CaptableFile["modules"][number];
type Settings = Record<string, unknown>;

const at = (index: number, type: string) => `modules[${index}] (${type})`;

function schemaErrors(data: unknown): string[] {
  const parsed = captableSchema.safeParse(data);
  if (parsed.success) return [];
  const modules = (data as { modules?: unknown } | null)?.modules;
  return parsed.error.issues.map(({ path, message }) => {
    if (path[0] === "modules" && typeof path[1] === "number" && Array.isArray(modules)) {
      const type = (modules[path[1]] as { type?: unknown } | null)?.type;
      const field = path.slice(2).join(".");
      return `${at(path[1], String(type))}${field ? ` ${field}` : ""}: ${message}`;
    }
    return `${path.join(".") || "file"}: ${message}`;
  });
}

/** Settings that decide the numbers. When left out, the app uses a default that is likely wrong. */
function importantSettings(m: Module): string[] {
  switch (m.type) {
    case "convertible": {
      const cap = m.settings.capType === "uncapped" ? [] : ["capValue"];
      return ["capType", ...cap, "discount", ...(m.settings.hasInterest ? ["interestRate", "daysToConversion"] : []), ...(m.settings.hasFloor ? ["floorValue"] : [])];
    }
    case "safe":
      return {
        "post-money": ["postMoneyCap"],
        discount: ["discount"],
        mfn: [],
        "post-money-discount": ["postMoneyCap", "discount"],
        "pre-money": ["preMoneyCap"],
      }[m.settings.safeType];
    case "conversion":
      return m.settings.conversionSource === "manual" ? ["manualPreMoney"] : [];
    case "priced-round": {
      const s = m.settings;
      return [
        { "target-pre-money": "targetPreMoney", "target-post-money": "targetPostMoney", "target-dilution": "targetDilution" }[
          s.valuationMode ?? "target-pre-money"
        ],
        ...(s.proRataEnabled ? ["proRataMode", "proRataBase"] : []),
        ...(s.proRataEnabled && s.proRataMode !== "on-top" ? ["targetRoundSize"] : []),
      ];
    }
    default:
      return [];
  }
}

export function validateCaptable(data: unknown): FileCheck {
  const errors = schemaErrors(data);
  if (errors.length > 0) return { errors, warnings: [] };

  const { modules } = data as CaptableFile;
  const warnings: string[] = [];
  const first = modules[0];
  if (first.type !== "shareholder") return { errors: ["The first module must be of type shareholder."], warnings };

  const shares = new Set(Object.keys(first.inputs.shares));
  const programs = new Set(Object.keys(first.inputs.options));
  for (const name of shares) {
    if (programs.has(name)) errors.push(`"${name}" is both a shareholder and an option program. All names must be unique.`);
  }

  modules.forEach((m, i) => {
    const where = at(i, m.type);
    const checkNames = (names: string[], known: Set<string>, list: string) => {
      for (const name of names) {
        if (!known.has(name)) errors.push(`${where}: "${name}" is not in the shareholder module's ${list}. Add it there, with 0 if it holds nothing at the start.`);
      }
    };
    const checkLink = (field: string, target: number | null | undefined, type?: Module["type"]) => {
      if (target === null || target === undefined) return;
      if (target >= modules.length) errors.push(`${where} ${field}: there is no modules[${target}].`);
      else if (target <= i) errors.push(`${where} ${field}: ${at(target, modules[target].type)} is not further right.`);
      else if (type && modules[target].type !== type) errors.push(`${where} ${field}: ${at(target, modules[target].type)} is not a ${type}.`);
    };

    const settings: Settings = "settings" in m ? m.settings : {};
    for (const name of importantSettings(m)) {
      if (settings[name] === undefined) warnings.push(`${where}: ${name} is not set, so the app uses its default.`);
    }

    switch (m.type) {
      case "shareholder":
        if (i > 0) errors.push(`${where}: there can only be one shareholder module.`);
        break;
      case "convertible":
      case "safe":
        checkNames(Object.keys(m.inputs.investors), shares, "shares");
        checkLink("connectedConversionIndex", m.settings.connectedConversionIndex, "conversion");
        if (!Object.values(m.inputs.investors).some((v) => v > 0)) warnings.push(`${where}: nobody has invested.`);
        break;
      case "conversion":
        checkLink("connectedRoundIndex", m.settings.connectedRoundIndex, "priced-round");
        break;
      case "priced-round": {
        const rows = Object.entries(m.inputs.rows);
        checkNames(rows.map(([name]) => name), shares, "shares");
        const { proRataEnabled, proRataMode } = m.settings;
        if (proRataEnabled === false && rows.some(([, r]) => r.proRata || r.lead)) {
          warnings.push(`${where}: proRata and lead are ignored, as proRataEnabled is false.`);
        } else if (proRataEnabled === undefined && rows.some(([, r]) => r.proRata || r.lead)) {
          warnings.push(`${where}: rows use proRata or lead, but proRataEnabled is not set.`);
        } else if (proRataMode === "on-top" && rows.some(([, r]) => r.lead)) {
          warnings.push(`${where}: lead is ignored, as proRataMode is on-top.`);
        }
        break;
      }
      case "options-pool": {
        const targets = m.settings.autoTargets ?? [];
        const names = targets.map((t) => t.esopLabel);
        checkNames([...new Set([...Object.keys(m.inputs?.options ?? {}), ...names])], programs, "options");
        targets.forEach((t, n) => checkLink(`autoTargets[${n}].connectedModuleIndex`, t.connectedModuleIndex));
        if (new Set(names).size < names.length) errors.push(`${where}: an option program has more than one target.`);
        if (m.settings.mode === "manual" && targets.length > 0) warnings.push(`${where}: autoTargets are ignored, as mode is manual.`);
        if (m.settings.mode === "automatic" && targets.length === 0) warnings.push(`${where}: mode is automatic, but there are no autoTargets.`);
        break;
      }
    }
  });
  return { errors, warnings };
}
