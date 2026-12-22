import { doBoundsOverlap, isPointInsideBounds } from "@tscircuit/math-utils"
import { getMinimumSegmentDistance } from "../../route-geometry"
import type { RoutePoint } from "../../types"
import { getLogicalConnectionName } from "../connection-routes"
import {
  type ClearanceInput,
  createMeanderClearanceQuery,
  type MeanderClearanceQuery,
} from "./createMeanderClearanceQuery"
import { doesSegmentTouchBounds } from "./doesSegmentTouchBounds"
import { getPointToSegmentDistance } from "./getPointToSegmentDistance"
import { getSegmentBounds } from "./getSegmentBounds"
import { isRetainedSegment } from "./isRetainedSegment"

/** Check candidate bounds, obstacle clearance, and clearance from other connections. */
export const isCandidateGeometryValid = (
  input: ClearanceInput & { meanderPoints: RoutePoint[] },
  getLayerGeometry: MeanderClearanceQuery = createMeanderClearanceQuery(input),
): boolean => {
  const { bounds, meanderPoints } = input
  if (
    bounds &&
    meanderPoints.some((point) => !isPointInsideBounds(point, bounds))
  )
    return false
  const connectionName = getLogicalConnectionName(input.route)
  const obstacleMargin = input.route.traceThickness / 2 + input.obstacleMargin
  const hasNewGeometry = meanderPoints.some(
    (point) =>
      !isRetainedSegment({ start: point, end: point }, getLayerGeometry),
  )
  for (let index = 0; index < meanderPoints.length - 1; index++) {
    const start = meanderPoints[index]!
    const end = meanderPoints[index + 1]!
    const segment = { start, end }
    // Unchanged straight leads retain their existing clearance state.
    if (hasNewGeometry && isRetainedSegment(segment, getLayerGeometry)) continue
    const { obstacles, wires, vias } = getLayerGeometry(start.z)
    const segmentBounds = getSegmentBounds(segment, obstacleMargin)
    const isTerminalLead = index === 0 || index === meanderPoints.length - 2
    for (const obstacle of obstacles) {
      if (!doBoundsOverlap(segmentBounds, obstacle.bounds)) continue
      if (isTerminalLead && obstacle.connectedTo.includes(connectionName))
        continue
      if (doesSegmentTouchBounds(segment, obstacle.inflatedBounds)) return false
    }
    for (const wire of wires) {
      if (!doBoundsOverlap(segmentBounds, wire.bounds)) continue
      if (
        getMinimumSegmentDistance(start, end, wire.start, wire.end) <
        wire.clearance
      )
        return false
    }
    for (const via of vias) {
      if (!doBoundsOverlap(segmentBounds, via.bounds)) continue
      if (
        via.allowEndpoint &&
        (Math.hypot(via.x - start.x, via.y - start.y) <= 1e-8 ||
          Math.hypot(via.x - end.x, via.y - end.y) <= 1e-8)
      )
        continue
      if (getPointToSegmentDistance(via, segment) < via.clearance) return false
    }
  }
  return true
}
