import { isPointInsideBounds } from "@tscircuit/math-utils"
import type { RoutePoint } from "../../types"
import type { MeanderClearanceQuery } from "./createMeanderClearanceQuery"
import { getPointToSegmentDistance } from "./getPointToSegmentDistance"

/** Both ends must lie on the same original segment, even at a bend. */
export const isRetainedSegment = (
  { start, end }: { start: RoutePoint; end: RoutePoint },
  getLayerGeometry: MeanderClearanceQuery,
): boolean => {
  if (start.z !== end.z) return false
  for (const original of getLayerGeometry(start.z).originals) {
    if (!isPointInsideBounds(start, original.bounds)) continue
    if (
      getPointToSegmentDistance(start, original) <= 1e-9 &&
      getPointToSegmentDistance(end, original) <= 1e-9
    )
      return true
  }
  return false
}
