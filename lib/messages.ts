/** Problems with a table, shown in the modules and by the agent skill's script. Links are markdown. */

export const UNSOLVED_MESSAGE =
  "No share price works for this round. Use more decimals, a higher pre-money or smaller option pools.";

export const PLACEMENT_WARNING =
  "Adding options here only dilutes the existing shareholders and not the convertible holders. \n\nIf the ESOP increase is part of the round and conversion happens at the cap or floor, it should usually dilute both. If so, move this module after the Conversion.\n\nCheck your agreement! [More in docs](/docs/options#before-or-after-a-conversion)";

export const SIDE_LETTER_WARNING =
  "The YC side letter only covers shares from YC SAFE modules with a post-money cap that convert in this round. [More in docs](/docs/priced-rounds#yc-safe-pro-rata-side-letter)";

export const TARGET_EXCEEDED_WARNING = "Target % fd is already exceeded — cannot reduce existing shares";

export const NOT_CONNECTED_MESSAGE = "Not connected to a Conversion module";
