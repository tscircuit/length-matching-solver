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
      const halfWidth = obstacle.width / 2
      const halfHeight = obstacle.height / 2
      const radians = ((obstacle.ccwRotationDegrees ?? 0) * Math.PI) / 180
      const cos = Math.cos(radians)
      const sin = Math.sin(radians)
      const extentX = Math.abs(cos) * halfWidth + Math.abs(sin) * halfHeight
      const extentY = Math.abs(sin) * halfWidth + Math.abs(cos) * halfHeight
      if (
        obstacle.center.x + extentX < minSegmentX ||
        obstacle.center.x - extentX > maxSegmentX ||
        obstacle.center.y + extentY < minSegmentY ||
        obstacle.center.y - extentY > maxSegmentY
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
      const startDx = start.x - obstacle.center.x
      const startDy = start.y - obstacle.center.y
      const endDx = end.x - obstacle.center.x
      const endDy = end.y - obstacle.center.y
      const localStart = {
        x: startDx * cos + startDy * sin,
        y: -startDx * sin + startDy * cos,
      }
      const localEnd = {
        x: endDx * cos + endDy * sin,
        y: -endDx * sin + endDy * cos,
      }
      const inflatedHalfWidth = halfWidth + obstacleMargin
      const inflatedHalfHeight = halfHeight + obstacleMargin
      if (
        (Math.abs(localStart.x) <= inflatedHalfWidth &&
          Math.abs(localStart.y) <= inflatedHalfHeight) ||
        (Math.abs(localEnd.x) <= inflatedHalfWidth &&
          Math.abs(localEnd.y) <= inflatedHalfHeight)
      )
        return false
      const corners = [
        { x: -inflatedHalfWidth, y: -inflatedHalfHeight },
        { x: inflatedHalfWidth, y: -inflatedHalfHeight },
        { x: inflatedHalfWidth, y: inflatedHalfHeight },
        { x: -inflatedHalfWidth, y: inflatedHalfHeight },
      ]
      for (let cornerIndex = 0; cornerIndex < corners.length; cornerIndex++) {
        const corner = corners[cornerIndex]
        const nextCorner = corners[(cornerIndex + 1) % corners.length]
        if (
          corner &&
          nextCorner &&
          getMinimumSegmentDistance(
            localStart,
            localEnd,
            corner,
            nextCorner,
          ) === 0
        )
          return false
      }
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
