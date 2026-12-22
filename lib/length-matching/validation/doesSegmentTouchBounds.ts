import { type Bounds, isPointInsideBounds } from "@tscircuit/math-utils"
import { getMinimumSegmentDistance } from "../../route-geometry"
import type { Segment } from "./getSegmentBounds"

/** Touching the boundary of an inflated obstacle counts as a collision. */
export const doesSegmentTouchBounds = (
  { start, end }: Segment,
  bounds: Bounds,
): boolean => {
  if (isPointInsideBounds(start, bounds) || isPointInsideBounds(end, bounds))
    return true
  const { minX, maxX, minY, maxY } = bounds
  const corners = [
    { x: minX, y: minY },
    { x: maxX, y: minY },
    { x: maxX, y: maxY },
    { x: minX, y: maxY },
  ]
  return corners.some(
    (corner, index) =>
      getMinimumSegmentDistance(
        start,
        end,
        corner,
        corners[(index + 1) % corners.length]!,
      ) === 0,
  )
}
