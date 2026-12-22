import type { Bounds, Point } from "@tscircuit/math-utils"

export type Segment = { start: Point; end: Point }

export const getSegmentBounds = (
  { start, end }: Segment,
  radius: number,
): Bounds => ({
  minX: Math.min(start.x, end.x) - radius,
  maxX: Math.max(start.x, end.x) + radius,
  minY: Math.min(start.y, end.y) - radius,
  maxY: Math.max(start.y, end.y) + radius,
})
