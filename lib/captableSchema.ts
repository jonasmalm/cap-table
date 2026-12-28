/**
 * Strict check of the v1 file format, for files that weren't made by the app.
 *
 * The app itself opens files leniently (lib/serialization.ts): it replaces what it doesn't
 * understand with defaults and leaves out investors it can't find. That keeps old files working, but
 * hides mistakes. This is only used by the agent skill's script and is not part of the app.
 */
import * as z from "zod";
import type {
  CapType,
  ConversionSource,
  OptionsPoolMode,
  ProRataBase,
  ProRataMode,
  SafeType,
  ValuationMode,
} from "@/types/modules";

/** One of the values of an app type. Doesn't compile if a value is missing or no longer exists. */
const choices = <T extends string>(values: Record<T, true>) => z.enum(Object.keys(values) as T[]);

const amount = z.number().min(0);
const fraction = (max: number) => z.number().min(0).max(max);
const decimals = z.int().min(0).max(10);
const link = (to: string) =>
  z.int().min(0).nullable().describe(`Index in \`modules\` (0 is the first) of ${to}. Must be further right than this module.`);
const investors = z
  .record(z.string(), amount)
  .describe("Amount invested by name. The names must be in the shareholder module's `shares`.");

const shareholder = z
  .strictObject({
    type: z.literal("shareholder"),
    inputs: z.strictObject({
      shares: z
        .record(z.string(), z.int().min(0))
        .describe("Shares today by name. Include everyone who invests in any later module, with 0."),
      options: z.record(z.string(), z.int().min(0)).describe("Options today by option program (ESOP)."),
    }),
  })
  .describe("Who owns what at the start. Must be the first module, and there is only one.");

const convertible = z
  .strictObject({
    type: z.literal("convertible"),
    settings: z.strictObject({
      capType: choices<CapType>({ "post-money": true, "pre-money": true, uncapped: true }).optional(),
      capValue: amount.optional().describe("Ignored when capType is uncapped."),
      discount: fraction(0.99).optional().describe("0.2 means 20%. 0 for none."),
      hasInterest: z.boolean().optional(),
      interestRate: fraction(1).optional().describe("Per year. 0.05 means 5%."),
      daysToConversion: z.int().min(1).optional(),
      hasFloor: z.boolean().optional(),
      floorValue: amount.optional().describe("Lowest valuation to convert at."),
      connectedConversionIndex: link("the conversion module it converts in"),
    }),
    inputs: z.strictObject({ investors }),
  })
  .describe("Money invested now that becomes shares later. For YC's standard SAFEs, use safe.");

const safe = z
  .strictObject({
    type: z.literal("safe"),
    settings: z.strictObject({
      safeType: choices<SafeType>({ "post-money": true, discount: true, mfn: true, "post-money-discount": true, "pre-money": true })
        .describe("post-money: today's standard, with a cap. pre-money: YC's old form from before 2018."),
      postMoneyCap: amount.optional().describe("For post-money and post-money-discount."),
      preMoneyCap: amount.optional().describe("For pre-money."),
      preMoneyDiscount: fraction(0.99).optional().describe("For pre-money. 0.2 means 20%. 0 for none."),
      discount: fraction(0.99).optional().describe("For discount and post-money-discount. 0.2 means 20%."),
      connectedConversionIndex: link("the conversion module it converts in"),
    }),
    inputs: z.strictObject({ investors }),
  })
  .describe("YC's standard SAFEs.");

const conversion = z
  .strictObject({
    type: z.literal("conversion"),
    settings: z.strictObject({
      conversionSource: choices<ConversionSource>({ "priced-round": true, manual: true }).describe("Where the share price comes from."),
      connectedRoundIndex: link("the priced round to take the price from, when conversionSource is priced-round").optional(),
      manualPreMoney: amount
        .optional()
        .describe("When conversionSource is manual: fully diluted pre-money, including the shares converted here."),
      roundConversionPrice: z.boolean().optional(),
      conversionPriceDecimals: decimals.optional().describe("Used when roundConversionPrice is true."),
    }),
  })
  .describe("Turns the convertibles and SAFEs linked to it into shares.");

const pricedRound = z
  .strictObject({
    type: z.literal("priced-round"),
    settings: z.strictObject({
      valuationMode: choices<ValuationMode>({ "target-pre-money": true, "target-post-money": true, "target-dilution": true }).optional(),
      targetPreMoney: amount.optional().describe("For target-pre-money. Fully diluted, including everything to the left."),
      targetPostMoney: amount.optional().describe("For target-post-money. Must be higher than the amount invested."),
      targetDilution: z.number().min(0.001).max(0.999).optional().describe("For target-dilution. 0.2 means 20%."),
      shareDecimals: decimals.optional().describe("Decimals in the share price. Use more when there are many shares."),
      proRataEnabled: z.boolean().optional().describe("When false, proRata and lead on the rows are ignored."),
      proRataMode: choices<ProRataMode>({ "target-size": true, "on-top": true })
        .optional()
        .describe("target-size: the round has a fixed size, and leads fill what is left. on-top: pro-rata is added to the round."),
      proRataBase: choices<ProRataBase>({ "fully-diluted": true, "non-fully-diluted": true, "yc-side-letter": true })
        .nullable()
        .optional()
        .describe(
          "What pro-rata is counted from. null: automatic (yc-side-letter if a YC SAFE with a post-money cap converts in the round, else non-fully-diluted)."
        ),
      targetRoundSize: amount.optional().describe("For proRataMode target-size."),
    }),
    inputs: z.strictObject({
      rows: z
        .record(
          z.string(),
          z.strictObject({
            proRata: z.boolean().optional(),
            lead: z.boolean().optional().describe("Only for proRataMode target-size."),
            targetInvestment: amount.optional().describe("Ignored for pro-rata and lead rows, which are calculated."),
          })
        )
        .describe("Investors in the round by name. The names must be in the shareholder module's `shares`."),
    }),
  })
  .describe("Sells new shares at a set price.");

const optionsPool = z
  .strictObject({
    type: z.literal("options-pool"),
    settings: z.strictObject({
      mode: choices<OptionsPoolMode>({ manual: true, automatic: true }),
      autoTargets: z
        .array(
          z.strictObject({
            esopLabel: z.string().describe("Name of the option program in the shareholder module's `options`."),
            targetFdPct: z.number().gt(0).lt(1).describe("Target share of the company, fully diluted. 0.1 means 10%."),
            connectedModuleIndex: link("the module after which the target should hold, usually the priced round"),
          })
        )
        .optional()
        .describe("For automatic mode."),
    }),
    inputs: z
      .strictObject({
        options: z.record(z.string(), z.int().min(0)).describe("Options to add by program. Leave out those with an automatic target."),
      })
      .optional(),
  })
  .describe("Adds options to an option program.");

const stockSplit = z
  .strictObject({ type: z.literal("stock-split"), settings: z.strictObject({ ratio: z.int().min(1) }) })
  .describe("Multiplies all shares and options.");

const totals = z.strictObject({ type: z.literal("totals") }).describe("Shows shares and ownership at this point.");

export const captableSchema = z
  .strictObject({
    version: z.literal(1),
    modules: z
      .array(z.discriminatedUnion("type", [shareholder, convertible, safe, conversion, pricedRound, optionsPool, stockSplit, totals]))
      .min(1)
      .describe("Events from left to right, which is the order they are calculated in."),
  })
  .describe("A .captable file. Fractions are 0-1, so 20% is 0.2. Amounts are plain numbers without a currency.");

export type CaptableFile = z.infer<typeof captableSchema>;

export const toJsonSchema = () => z.toJSONSchema(captableSchema, { io: "input" });
