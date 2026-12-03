import { getMinimumSegmentDistance } from "../../route-geometry"
import { getObstacleLayerIndexes } from "../../obstacles/getObstacleLayerIndexes"
import type {
  HighDensityRoute,
  Obstacle,
  RoutePoint,
  SimplifiedPcbTraces,
} from "../../types"
import { getLogicalConnectionName } from "../connection-routes"
import type { FixedCopperByLayer } from "../internal-types"
import { createFixedCopperByLayer } from "./createFixedCopperByLayer"

/** Check candidate bounds, obstacle clearance, and clearance from other connections. */
export const isCandidateGeometryValid = (input: {
  route: HighDensityRoute
  meanderPoints: RoutePoint[]
  routedRoutes: HighDensityRoute[]
  fixedCopperByLayer?: FixedCopperByLayer
  traces?: SimplifiedPcbTraces
  obstacles: Obstacle[]
  bounds?: { minX: number; maxX: number; minY: number; maxY: number }
  layerCount: number
  obstacleMargin: number
}): boolean => {
  const segmentTouchesInflatedObstacle = (
    start: RoutePoint,
    end: RoutePoint,
    obstacle: Obstacle,
    margin: number,
  ): boolean => {
    const minX = obstacle.center.x - obstacle.width / 2 - margin
    const maxX = obstacle.center.x + obstacle.width / 2 + margin
    const minY = obstacle.center.y - obstacle.height / 2 - margin
    const maxY = obstacle.center.y + obstacle.height / 2 + margin
    if (
      (start.x >= minX &&
        start.x <= maxX &&
        start.y >= minY &&
        start.y <= maxY) ||
      (end.x >= minX && end.x <= maxX && end.y >= minY && end.y <= maxY)
    )
      return true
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
  if (
    input.bounds &&
    input.meanderPoints.some(
      (point) =>
        point.x < input.bounds!.minX ||
        point.x > input.bounds!.maxX ||
        point.y < input.bounds!.minY ||
        point.y > input.bounds!.maxY,
    )
  )
    return false
  const pointToSegmentDistance = (
    point: { x: number; y: number },
    start: RoutePoint,
    end: RoutePoint,
  ): number => {
    const dx = end.x - start.x
    const dy = end.y - start.y
    const lengthSquared = dx * dx + dy * dy
    const progress =
      lengthSquared === 0
        ? 0
        : Math.max(
            0,
            Math.min(
              1,
              ((point.x - start.x) * dx + (point.y - start.y) * dy) /
                lengthSquared,
            ),
          )
    return Math.hypot(
      point.x - (start.x + progress * dx),
      point.y - (start.y + progress * dy),
    )
  }
  const isOnOriginalSegment = (start: RoutePoint, end: RoutePoint): boolean => {
    const originalPoints = input.route.route
    if (start.z !== end.z) return false
    for (let index = 0; index < originalPoints.length - 1; index++) {
      const originalStart = originalPoints[index]!
      const originalEnd = originalPoints[index + 1]!
      if (
        originalStart.z === start.z &&
        originalEnd.z === start.z &&
        pointToSegmentDistance(start, originalStart, originalEnd) <= 1e-9 &&
        pointToSegmentDistance(end, originalStart, originalEnd) <= 1e-9
      )
        return true
    }
    return false
  }
  const hasNewGeometry = input.meanderPoints.some(
    (point) => !isOnOriginalSegment(point, point),
  )
  const resolvedFixedCopperByLayer =
    input.fixedCopperByLayer ??
    (input.traces
      ? createFixedCopperByLayer(input.traces, input.layerCount)
      : undefined)
  const connectionName = getLogicalConnectionName(input.route)
  const obstacleMargin = input.route.traceThickness / 2 + input.obstacleMargin
  const meanderXs = input.meanderPoints.map((point) => point.x)
  const meanderYs = input.meanderPoints.map((point) => point.y)
  const minMeanderX = Math.min(...meanderXs) - obstacleMargin
  const maxMeanderX = Math.max(...meanderXs) + obstacleMargin
  const minMeanderY = Math.min(...meanderYs) - obstacleMargin
  const maxMeanderY = Math.max(...meanderYs) + obstacleMargin
  // Scan every obstacle once per candidate instead of once per segment.
  const nearbyObstacles = input.obstacles.filter(
    ({ center, width, height }) =>
      !(
        center.x + width / 2 < minMeanderX ||
        center.x - width / 2 > maxMeanderX ||
        center.y + height / 2 < minMeanderY ||
        center.y - height / 2 > maxMeanderY
      ),
  )
  for (let index = 0; index < input.meanderPoints.length - 1; index++) {
    const start = input.meanderPoints[index]!
    const end = input.meanderPoints[index + 1]!
    // A replacement includes unchanged straight leads. Preserve their existing
    // clearance state; only newly introduced copper is subject to this check.
    if (hasNewGeometry && isOnOriginalSegment(start, end)) continue
    const minSegmentX = Math.min(start.x, end.x) - obstacleMargin
    const maxSegmentX = Math.max(start.x, end.x) + obstacleMargin
    const minSegmentY = Math.min(start.y, end.y) - obstacleMargin
    const maxSegmentY = Math.max(start.y, end.y) + obstacleMargin
    for (const obstacle of nearbyObstacles) {
      if (
        obstacle.center.x + obstacle.width / 2 < minSegmentX ||
        obstacle.center.x - obstacle.width / 2 > maxSegmentX ||
        obstacle.center.y + obstacle.height / 2 < minSegmentY ||
        obstacle.center.y - obstacle.height / 2 > maxSegmentY
      )
        continue
      if (
        !getObstacleLayerIndexes(obstacle, input.layerCount).includes(start.z)
      )
        continue
      const isTerminalLead =
        index === 0 || index === input.meanderPoints.length - 2
      if (isTerminalLead && obstacle.connectedTo.includes(connectionName))
        continue
      if (segmentTouchesInflatedObstacle(start, end, obstacle, obstacleMargin))
        return false
    }
    const fixedCopper = resolvedFixedCopperByLayer?.[start.z]
    if (fixedCopper) {
      for (const segment of fixedCopper.segments) {
        const radius = segment.width / 2
        if (
          Math.max(segment.start.x, segment.end.x) + radius < minSegmentX ||
          Math.min(segment.start.x, segment.end.x) - radius > maxSegmentX ||
          Math.max(segment.start.y, segment.end.y) + radius < minSegmentY ||
          Math.min(segment.start.y, segment.end.y) - radius > maxSegmentY
        )
          continue
        if (
          getMinimumSegmentDistance(start, end, segment.start, segment.end) <
          obstacleMargin + segment.width / 2
        )
          return false
      }
      for (const via of fixedCopper.vias) {
        const radius = via.diameter / 2
        if (
          via.x + radius < minSegmentX ||
          via.x - radius > maxSegmentX ||
          via.y + radius < minSegmentY ||
          via.y - radius > maxSegmentY
        )
          continue
        if (
          pointToSegmentDistance(via, start, end) <
          obstacleMargin + via.diameter / 2
        )
          return false
      }
    }
    for (const otherRoute of input.routedRoutes) {
      const sameConnection =
        getLogicalConnectionName(otherRoute) === connectionName
      for (const via of otherRoute.vias) {
        if (via.zLayers && !via.zLayers.includes(start.z)) continue
        const radius = otherRoute.viaDiameter / 2
        if (
          via.x + radius < minSegmentX ||
          via.x - radius > maxSegmentX ||
          via.y + radius < minSegmentY ||
          via.y - radius > maxSegmentY
        )
          continue
        const touchesSegmentEndpoint =
          Math.hypot(via.x - start.x, via.y - start.y) <= 1e-8 ||
          Math.hypot(via.x - end.x, via.y - end.y) <= 1e-8
        const requiredDistance =
          input.route.traceThickness / 2 +
          otherRoute.viaDiameter / 2 +
          input.obstacleMargin
        if (
          !(sameConnection && touchesSegmentEndpoint) &&
          pointToSegmentDistance(via, start, end) < requiredDistance
        )
          return false
      }
      if (sameConnection) continue
      for (
        let otherIndex = 0;
        otherIndex < otherRoute.route.length - 1;
        otherIndex++
      ) {
        const otherStart = otherRoute.route[otherIndex]!
        const otherEnd = otherRoute.route[otherIndex + 1]!
        if (start.z !== otherStart.z || start.z !== otherEnd.z) continue
        const radius = otherRoute.traceThickness / 2
        if (
          Math.max(otherStart.x, otherEnd.x) + radius < minSegmentX ||
          Math.min(otherStart.x, otherEnd.x) - radius > maxSegmentX ||
          Math.max(otherStart.y, otherEnd.y) + radius < minSegmentY ||
          Math.min(otherStart.y, otherEnd.y) - radius > maxSegmentY
        )
          continue
        const requiredDistance =
          input.route.traceThickness / 2 +
          otherRoute.traceThickness / 2 +
          input.obstacleMargin
        if (
          getMinimumSegmentDistance(start, end, otherStart, otherEnd) <
          requiredDistance
        )
          return false
      }
    }
  }
  return true
}
