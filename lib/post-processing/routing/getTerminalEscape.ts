import type { SearchGeometryValidator } from "../geometry/createSearchGeometryValidator"
import type { Point } from "../model/internal-types"
import type { CoupledPathPoint } from "./types"
import { MAX_START_TERMINAL_TURN_DEGREES } from "./getForwardPairSearchStart"
import { resolveTerminalFanoutStation } from "./resolveTerminalFanoutStation"

type TerminalEscape = {
  terminal: "start" | "end"
  anchor: CoupledPathPoint
  points: [Point, Point]
  spineDirection: Point
  normal: Point
  centerlineSpacing: number
  side: 1 | -1
  maxUncoupledLength?: number
  spineLength: number
  bendDistance: number
  searchStep: number
  getValidator: (tips?: Point[]) => SearchGeometryValidator
}

export function getTerminalEscape({
  terminal,
  anchor,
  points,
  spineDirection,
  normal,
  centerlineSpacing,
  side,
  maxUncoupledLength,
  spineLength,
  bendDistance,
  searchStep,
  getValidator,
}: TerminalEscape) {
  const isStart = terminal === "start"
  const sign = isStart ? 1 : -1
  const escapeDirection = {
    x: sign * spineDirection.x,
    y: sign * spineDirection.y,
  }
  // If a fixed tie blocks the direct exit, try an outward 45° bend.
  const distances = bendDistance ? [0, bendDistance] : [0]
  let station: CoupledPathPoint | null = null
  for (const distance of distances) {
    const tips =
      distance === 0
        ? points
        : points.map((point, lane) => {
            const outward = lane === 0 ? side : -side
            return {
              x: point.x + distance * (escapeDirection.x + outward * normal.x),
              y: point.y + distance * (escapeDirection.y + outward * normal.y),
            }
          })

    const validator = getValidator(distance ? tips : undefined)
    station = resolveTerminalFanoutStation({
      anchor: {
        ...anchor,
        x: anchor.x + distance * escapeDirection.x,
        y: anchor.y + distance * escapeDirection.y,
      },
      escapeDirection,
      pathDirection: spineDirection,
      centerlineSpacing,
      side,
      lanes: [
        { point: tips[0]!, polarity: 1 },
        { point: tips[1]!, polarity: -1 },
      ],
      maxUncoupledLength:
        maxUncoupledLength === undefined
          ? undefined
          : maxUncoupledLength - distance * Math.SQRT2,
      availableTravelDistance: spineLength - distance,
      maximumTurnDegrees: distance
        ? 45
        : isStart
          ? MAX_START_TERMINAL_TURN_DEGREES
          : 45,
      searchStep: searchStep,
      isValid: (station) =>
        validator.isTerminalFanoutValid(station, spineDirection, terminal),
    })
    if (station) return station
  }
  return null
}
