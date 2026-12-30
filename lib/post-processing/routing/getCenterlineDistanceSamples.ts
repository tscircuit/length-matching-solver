import type { ParsedTrace } from "../model/internal-types"

const EDGE_GAP_SAMPLES = [0.75, 0.5, 1, 0.25, 1.25]

/** Generate deterministic nominal pair spacings around an optional soft range. */
export const getCenterlineDistanceSamples = (input: {
  minimumCenterlineDistance?: number
  maximumCenterlineDistance?: number
  first: ParsedTrace
  second: ParsedTrace
}): number[] => {
  const {
    minimumCenterlineDistance: minimum,
    maximumCenterlineDistance: maximum,
  } = input
  const { first, second } = input
  const gap = Math.max(
    first.source.minTraceClearance ?? 0,
    second.source.minTraceClearance ?? 0,
  )
  const touching = first.width / 2 + second.width / 2
  const legacy = EDGE_GAP_SAMPLES.map(
    (edgeGap) => edgeGap + first.width / 2 + second.width / 2,
  )
  if (minimum === undefined && maximum === undefined && gap === 0) return legacy
  if (gap > 0) legacy.push(touching + gap)
  const distanceSamples =
    minimum !== undefined && maximum !== undefined
      ? [
          (minimum + maximum) / 2,
          minimum,
          maximum,
          minimum - 0.25,
          maximum + 0.25,
        ]
      : minimum !== undefined
        ? [minimum, minimum + 0.25, minimum + 0.5, minimum - 0.25, minimum + 1]
        : maximum !== undefined
          ? [
              maximum,
              maximum - 0.25,
              maximum - 0.5,
              maximum + 0.25,
              maximum - 1,
            ]
          : []
  const feasible = [...distanceSamples, ...legacy].filter(
    (distance) => distance > touching && distance >= touching + gap,
  )
  return feasible.filter(
    (distance, index) =>
      feasible.findIndex(
        (otherDistance) => Math.abs(otherDistance - distance) < 1e-8,
      ) === index,
  )
}
