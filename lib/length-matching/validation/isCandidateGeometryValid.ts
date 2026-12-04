import { getTraceCopperGeometry } from "../../post-processing/model/getTraceCopperGeometry"
import { getLayerName } from "../../post-processing/geometry/getLayerName"
import { getMinimumSegmentDistance } from "../../route-geometry"
import { getObstacleLayerIndexes } from "../../obstacles/getObstacleLayerIndexes"
import type {
  HighDensityRoute,
  Obstacle,
  RoutePoint,
  SimplifiedPcbTraces,
} from "../../types"
import { getLogicalConnectionName } from "../connection-routes"

/** Check candidate bounds, obstacle clearance, and clearance from other connections. */
export const isCandidateGeometryValid = (input: {
  route: HighDensityRoute
  meanderPoints: RoutePoint[]
  routedRoutes: HighDensityRoute[]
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
  const sameRoutePoint = (a: RoutePoint, b: RoutePoint): boolean =>
    a.z === b.z && Math.hypot(a.x - b.x, a.y - b.y) <= 1e-8
  const meanderStart = input.meanderPoints[0]
  const meanderEnd = input.meanderPoints[input.meanderPoints.length - 1]
  const isReplacedSegment = (
    otherRoute: HighDensityRoute,
    otherStart: RoutePoint,
    otherEnd: RoutePoint,
  ): boolean => {
    if (otherRoute !== input.route || !meanderStart || !meanderEnd) return false
    return (
      (sameRoutePoint(otherStart, meanderStart) &&
        sameRoutePoint(otherEnd, meanderEnd)) ||
      (sameRoutePoint(otherStart, meanderEnd) &&
        sameRoutePoint(otherEnd, meanderStart))
    )
  }
  const hasNewGeometry = input.meanderPoints.some(
    (point) =>
      !input.route.route.slice(1).some((end, i): boolean => {
        const start = input.route.route[i]!
        return (
          start.z === point.z &&
          end.z === point.z &&
          pointToSegmentDistance(point, start, end) <= 1e-9
        )
      }),
  )
  const traceCopperGeometry = (input.traces ?? []).map((trace) =>
    getTraceCopperGeometry(trace, input.layerCount),
  )
  const connectionName = getLogicalConnectionName(input.route)
  const obstacleMargin = input.route.traceThickness / 2 + input.obstacleMargin
  for (let index = 0; index < input.meanderPoints.length - 1; index++) {
    const start = input.meanderPoints[index]!
    const end = input.meanderPoints[index + 1]!
    // A replacement includes unchanged straight leads. Preserve their existing
    // clearance state; only newly introduced copper is subject to this check.
    const isRetainedSegment = input.route.route
      .slice(1)
      .some((originalEnd, i): boolean => {
        const originalStart = input.route.route[i]!
        return (
          start.z === end.z &&
          originalStart.z === start.z &&
          originalEnd.z === end.z &&
          pointToSegmentDistance(start, originalStart, originalEnd) <= 1e-9 &&
          pointToSegmentDistance(end, originalStart, originalEnd) <= 1e-9
        )
      })
    if (hasNewGeometry && isRetainedSegment) continue
    const minSegmentX = Math.min(start.x, end.x) - obstacleMargin
    const maxSegmentX = Math.max(start.x, end.x) + obstacleMargin
    const minSegmentY = Math.min(start.y, end.y) - obstacleMargin
    const maxSegmentY = Math.max(start.y, end.y) + obstacleMargin
    for (const obstacle of input.obstacles) {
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
    const layer = getLayerName(start.z, input.layerCount)
    for (const { segments, vias } of traceCopperGeometry) {
      for (const segment of segments) {
        if (segment.layer !== layer) continue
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
      for (const via of vias) {
        if (!via.layers.includes(layer)) continue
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
      if (sameConnection && !hasNewGeometry) continue
      for (
        let otherIndex = 0;
        otherIndex < otherRoute.route.length - 1;
        otherIndex++
      ) {
        const otherStart = otherRoute.route[otherIndex]!
        const otherEnd = otherRoute.route[otherIndex + 1]!
        if (start.z !== otherStart.z || start.z !== otherEnd.z) continue
        if (
          sameConnection &&
          isReplacedSegment(otherRoute, otherStart, otherEnd)
        )
          continue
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
