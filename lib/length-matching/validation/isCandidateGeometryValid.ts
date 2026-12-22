import { getMinimumSegmentDistance } from "../../route-geometry"
import type { Obstacle, RoutePoint } from "../../types"
import { getLogicalConnectionName } from "../connection-routes"
import {
  type ClearanceInput,
  createMeanderClearanceQuery,
} from "./createMeanderClearanceQuery"

type Point = { x: number; y: number }

/** Check candidate bounds, obstacle clearance, and clearance from other connections. */
export const isCandidateGeometryValid = (
  input: ClearanceInput & { meanderPoints: RoutePoint[] },
  getLayerGeometry = createMeanderClearanceQuery(input),
): boolean => {
  const connectionName = getLogicalConnectionName(input.route)
  const obstacleMargin = input.route.traceThickness / 2 + input.obstacleMargin
  const { meanderPoints: points } = input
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
  const pointToSegmentDistance = (
    point: { x: number; y: number },
    start: Point,
    end: Point,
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
  const retained = (a: RoutePoint, b: RoutePoint): boolean => {
    if (a.z !== b.z) return false
    for (const segment of getLayerGeometry(a.z).originals) {
      if (
        a.x < segment.minX ||
        a.x > segment.maxX ||
        a.y < segment.minY ||
        a.y > segment.maxY
      )
        continue
      const { start, end } = segment
      if (
        pointToSegmentDistance(a, start, end) <= 1e-9 &&
        pointToSegmentDistance(b, start, end) <= 1e-9
      )
        return true
    }
    return false
  }
  if (
    input.bounds &&
    points.some(
      (point) =>
        point.x < input.bounds!.minX ||
        point.x > input.bounds!.maxX ||
        point.y < input.bounds!.minY ||
        point.y > input.bounds!.maxY,
    )
  )
    return false
  const hasNewGeometry = points.some((point) => !retained(point, point))
  for (let index = 0; index < points.length - 1; index++) {
    const start = points[index]!
    const end = points[index + 1]!
    // Unchanged straight leads retain their existing clearance state.
    if (hasNewGeometry && retained(start, end)) continue
    const { obstacles, wires, vias } = getLayerGeometry(start.z)
    const minSegmentX = Math.min(start.x, end.x) - obstacleMargin
    const maxSegmentX = Math.max(start.x, end.x) + obstacleMargin
    const minSegmentY = Math.min(start.y, end.y) - obstacleMargin
    const maxSegmentY = Math.max(start.y, end.y) + obstacleMargin
    for (const obstacle of obstacles) {
      if (
        obstacle.center.x + obstacle.width / 2 < minSegmentX ||
        obstacle.center.x - obstacle.width / 2 > maxSegmentX ||
        obstacle.center.y + obstacle.height / 2 < minSegmentY ||
        obstacle.center.y - obstacle.height / 2 > maxSegmentY
      )
        continue
      const isTerminalLead = index === 0 || index === points.length - 2
      if (isTerminalLead && obstacle.connectedTo.includes(connectionName))
        continue
      if (segmentTouchesInflatedObstacle(start, end, obstacle, obstacleMargin))
        return false
    }
    for (const wire of wires) {
      if (
        Math.max(wire.start.x, wire.end.x) + wire.radius < minSegmentX ||
        Math.min(wire.start.x, wire.end.x) - wire.radius > maxSegmentX ||
        Math.max(wire.start.y, wire.end.y) + wire.radius < minSegmentY ||
        Math.min(wire.start.y, wire.end.y) - wire.radius > maxSegmentY
      )
        continue
      if (
        getMinimumSegmentDistance(start, end, wire.start, wire.end) <
        wire.clearance
      )
        return false
    }
    for (const via of vias) {
      if (
        via.x + via.radius < minSegmentX ||
        via.x - via.radius > maxSegmentX ||
        via.y + via.radius < minSegmentY ||
        via.y - via.radius > maxSegmentY
      )
        continue
      if (
        via.allowEndpoint &&
        (Math.hypot(via.x - start.x, via.y - start.y) <= 1e-8 ||
          Math.hypot(via.x - end.x, via.y - end.y) <= 1e-8)
      )
        continue
      if (pointToSegmentDistance(via, start, end) < via.clearance)
        return false
    }
  }
  return true
}
