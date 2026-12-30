import type { CopperSegment } from "../model/internal-types"

/** Only a foreign wire can raise the usual gap for a moving wire. */
export const getWireClearance = (
  connectionName: string,
  minTraceClearance: number | undefined,
  other: CopperSegment,
  defaultGap: number,
): number => {
  if (
    other.wireClearance === undefined ||
    other.connectionName === connectionName
  )
    return defaultGap
  return Math.max(defaultGap, minTraceClearance ?? 0, other.wireClearance)
}
