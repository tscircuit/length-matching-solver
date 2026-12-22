import { type Point, pointToSegmentClosestPoint } from "@tscircuit/math-utils"
import type { Segment } from "./getSegmentBounds"

export const getPointToSegmentDistance = (
  point: Point,
  { start, end }: Segment,
): number => {
  const closest = pointToSegmentClosestPoint(point, start, end)
  // Match getMinimumSegmentDistance's rounding at exact clearance boundaries.
  return Math.hypot(point.x - closest.x, point.y - closest.y)
}
