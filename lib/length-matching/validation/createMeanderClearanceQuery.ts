import { getTraceCopperGeometry } from "../../post-processing/model/getTraceCopperGeometry"
import { getLayerName } from "../../post-processing/geometry/getLayerName"
import { getObstacleLayerIndexes } from "../../obstacles/getObstacleLayerIndexes"
import type {
  HighDensityRoute,
  Obstacle,
  SimplifiedPcbTraces,
} from "../../types"
import { getLogicalConnectionName } from "../connection-routes"
import type { SegmentCandidate } from "../internal-types"

type Point = { x: number; y: number }
type Segment = { start: Point; end: Point }
type OriginalSegment = Segment & {
  minX: number
  maxX: number
  minY: number
  maxY: number
}
type Wire = Segment & { radius: number; clearance: number }
type Via = Point & {
  radius: number
  clearance: number
  allowEndpoint: boolean
}
type LayerGeometry = {
  originals: OriginalSegment[]
  obstacles: Obstacle[]
  wires: Wire[]
  vias: Via[]
}

export type ClearanceInput = {
  route: HighDensityRoute
  routedRoutes: HighDensityRoute[]
  traces?: SimplifiedPcbTraces
  obstacles: Obstacle[]
  bounds?: { minX: number; maxX: number; minY: number; maxY: number }
  layerCount: number
  obstacleMargin: number
}

/** Prepare the copper reachable during one depth search. Rebuild for the next
 * fit, since committing a meander or moving its partner changes the blockers. */
export const createMeanderClearanceQuery = (
  input: ClearanceInput,
  candidate?: SegmentCandidate,
): ((z: number) => LayerGeometry) => {
  const connectionName = getLogicalConnectionName(input.route)
  const halfWidth = input.route.traceThickness / 2
  const obstacleMargin = halfWidth + input.obstacleMargin
  const fixedCopper = (input.traces ?? []).map((trace) =>
    getTraceCopperGeometry(trace, input.layerCount),
  )
  // Teeth extend at most maximumDepth normal to the baseline. Rounding cuts
  // corners inside that envelope. Include both sides for balanced profiles.
  let minX = -Infinity
  let maxX = Infinity
  let minY = -Infinity
  let maxY = Infinity
  if (candidate) {
    const start = input.route.route[candidate.segmentIndex]!
    const end = input.route.route[candidate.segmentIndex + 1]!
    const padding = obstacleMargin + 1e-9
    const scale = candidate.maximumDepth / candidate.segmentLength
    const padX = padding + Math.abs(end.y - start.y) * scale
    const padY = padding + Math.abs(end.x - start.x) * scale
    minX = Math.min(start.x, end.x) - padX
    maxX = Math.max(start.x, end.x) + padX
    minY = Math.min(start.y, end.y) - padY
    maxY = Math.max(start.y, end.y) + padY
  }
  const overlaps = (start: Point, end: Point, radius: number): boolean =>
    Math.max(start.x, end.x) + radius >= minX &&
    Math.min(start.x, end.x) - radius <= maxX &&
    Math.max(start.y, end.y) + radius >= minY &&
    Math.min(start.y, end.y) - radius <= maxY

  // Keep exact clearance sums in their original order at tangent boundaries.
  const layers = new Map<number, LayerGeometry>()
  return (z: number): LayerGeometry => {
    const cached = layers.get(z)
    if (cached) return cached
    const layer = getLayerName(z, input.layerCount)
    const obstacles = input.obstacles.filter(
      (obstacle) =>
        obstacle.center.x + obstacle.width / 2 >= minX &&
        obstacle.center.x - obstacle.width / 2 <= maxX &&
        obstacle.center.y + obstacle.height / 2 >= minY &&
        obstacle.center.y - obstacle.height / 2 <= maxY &&
        getObstacleLayerIndexes(obstacle, input.layerCount).includes(z),
    )
    const originals: OriginalSegment[] = []
    for (let i = 1; i < input.route.route.length; i++) {
      const start = input.route.route[i - 1]!
      const end = input.route.route[i]!
      if (start.z === z && end.z === z && overlaps(start, end, 0))
        originals.push({
          start,
          end,
          minX: Math.min(start.x, end.x) - 1e-9,
          maxX: Math.max(start.x, end.x) + 1e-9,
          minY: Math.min(start.y, end.y) - 1e-9,
          maxY: Math.max(start.y, end.y) + 1e-9,
        })
    }
    const wires: Wire[] = []
    const vias: Via[] = []
    for (const copper of fixedCopper) {
      for (const { start, end, width, layer: wireLayer } of copper.segments) {
        const radius = width / 2
        if (wireLayer === layer && overlaps(start, end, radius))
          wires.push({ start, end, radius, clearance: obstacleMargin + radius })
      }
      for (const via of copper.vias) {
        const radius = via.diameter / 2
        if (via.layers.includes(layer) && overlaps(via, via, radius))
          vias.push({
            x: via.x,
            y: via.y,
            radius,
            clearance: obstacleMargin + radius,
            allowEndpoint: false,
          })
      }
    }
    for (const route of input.routedRoutes) {
      const sameConnection = getLogicalConnectionName(route) === connectionName
      const viaRadius = route.viaDiameter / 2
      for (const via of route.vias) {
        if (via.zLayers && !via.zLayers.includes(z)) continue
        if (overlaps(via, via, viaRadius))
          vias.push({
            x: via.x,
            y: via.y,
            radius: viaRadius,
            clearance: halfWidth + viaRadius + input.obstacleMargin,
            allowEndpoint: sameConnection,
          })
      }
      if (sameConnection) continue
      const radius = route.traceThickness / 2
      for (let i = 1; i < route.route.length; i++) {
        const start = route.route[i - 1]!
        const end = route.route[i]!
        if (start.z === z && end.z === z && overlaps(start, end, radius))
          wires.push({
            start,
            end,
            radius,
            clearance: halfWidth + radius + input.obstacleMargin,
          })
      }
    }
    const geometry = { originals, obstacles, wires, vias }
    layers.set(z, geometry)
    return geometry
  }
}
