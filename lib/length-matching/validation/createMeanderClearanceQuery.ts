import {
  type Bounds,
  doBoundsOverlap,
  getBoundFromCenteredRect,
  type Point,
} from "@tscircuit/math-utils"
import { getObstacleLayerIndexes } from "../../obstacles/getObstacleLayerIndexes"
import { getLayerName } from "../../post-processing/geometry/getLayerName"
import { getWireClearance } from "../../post-processing/geometry/getWireClearance"
import { getTraceCopperGeometry } from "../../post-processing/model/getTraceCopperGeometry"
import type {
  HighDensityRoute,
  Obstacle,
  RoutePoint,
  SimplifiedPcbTraces,
} from "../../types"
import { getLogicalConnectionName } from "../connection-routes"
import type { SegmentCandidate } from "../internal-types"
import { getSegmentBounds, type Segment } from "./getSegmentBounds"

type LayerIndex = RoutePoint["z"]
type BoundedSegment = Segment & { bounds: Bounds }
type Wire = BoundedSegment & { clearance: number }
type Via = Point & {
  bounds: Bounds
  clearance: number
  allowEndpoint: boolean
}
type BoundedObstacle = {
  bounds: Bounds
  inflatedBounds: Bounds
  connectedTo: Obstacle["connectedTo"]
}
type LayerGeometry = {
  originals: BoundedSegment[]
  obstacles: BoundedObstacle[]
  wires: Wire[]
  vias: Via[]
}

export type MeanderClearanceQuery = (z: LayerIndex) => LayerGeometry

export type ClearanceInput = {
  route: HighDensityRoute
  routedRoutes: HighDensityRoute[]
  traces?: SimplifiedPcbTraces
  obstacles: Obstacle[]
  bounds?: Bounds
  layerCount: number
  obstacleMargin: number
}

/** Prepare the copper reachable during one depth search. Rebuild for the next
 * fit, since committing a meander or moving its partner changes the blockers. */
export const createMeanderClearanceQuery = (
  input: ClearanceInput,
  candidate?: SegmentCandidate,
): MeanderClearanceQuery => {
  const connectionName = getLogicalConnectionName(input.route)
  const halfWidth = input.route.traceThickness / 2
  const obstacleMargin = halfWidth + input.obstacleMargin
  const { traces = [] } = input
  const fixedCopper = traces.map((trace) =>
    getTraceCopperGeometry(trace, input.layerCount),
  )
  // Final validation can span several meanders, so only restrict individual fits.
  const sweep: Bounds = {
    minX: -Infinity,
    maxX: Infinity,
    minY: -Infinity,
    maxY: Infinity,
  }
  if (candidate) {
    // Project the maximum depth along both normals for balanced profiles.
    const start = input.route.route[candidate.segmentIndex]!
    const end = input.route.route[candidate.segmentIndex + 1]!
    const padding = obstacleMargin + 1e-9
    const scale = candidate.maximumDepth / candidate.segmentLength
    const padX = padding + Math.abs(end.y - start.y) * scale
    const padY = padding + Math.abs(end.x - start.x) * scale
    sweep.minX = Math.min(start.x, end.x) - padX
    sweep.maxX = Math.max(start.x, end.x) + padX
    sweep.minY = Math.min(start.y, end.y) - padY
    sweep.maxY = Math.max(start.y, end.y) + padY
  }

  const layers = new Map<LayerIndex, LayerGeometry>()
  return (z: LayerIndex): LayerGeometry => {
    const cached = layers.get(z)
    if (cached) return cached
    const layer = getLayerName(z, input.layerCount)
    const obstacles: BoundedObstacle[] = []
    for (const obstacle of input.obstacles) {
      const bounds = getBoundFromCenteredRect(obstacle)
      if (!doBoundsOverlap(bounds, sweep)) continue
      if (!getObstacleLayerIndexes(obstacle, input.layerCount).includes(z))
        continue
      obstacles.push({
        bounds,
        connectedTo: obstacle.connectedTo,
        inflatedBounds: {
          minX: bounds.minX - obstacleMargin,
          maxX: bounds.maxX + obstacleMargin,
          minY: bounds.minY - obstacleMargin,
          maxY: bounds.maxY + obstacleMargin,
        },
      })
    }
    const originals: BoundedSegment[] = []
    for (let i = 1; i < input.route.route.length; i++) {
      const start = input.route.route[i - 1]!
      const end = input.route.route[i]!
      if (start.z !== z || end.z !== z) continue
      const bounds = getSegmentBounds({ start, end }, 1e-9)
      if (doBoundsOverlap(bounds, sweep)) originals.push({ start, end, bounds })
    }
    // Keep exact clearance sums in their original order at tangent boundaries.
    const wires: Wire[] = []
    const vias: Via[] = []
    for (const copper of fixedCopper) {
      for (const segment of copper.segments) {
        if (segment.layer !== layer) continue
        const { start, end, width } = segment
        const gap = getWireClearance(
          connectionName,
          input.route.minTraceClearance,
          segment,
          input.obstacleMargin,
        )
        // The sweep and segment tests already include the board margin.
        const radius = width / 2 + (gap - input.obstacleMargin)
        const bounds = getSegmentBounds(segment, radius)
        if (doBoundsOverlap(bounds, sweep))
          wires.push({
            start,
            end,
            bounds,
            clearance: halfWidth + gap + width / 2,
          })
      }
      for (const via of copper.vias) {
        if (!via.layers.includes(layer)) continue
        const radius = via.diameter / 2
        const bounds = getSegmentBounds({ start: via, end: via }, radius)
        if (doBoundsOverlap(bounds, sweep))
          vias.push({
            x: via.x,
            y: via.y,
            bounds,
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
        const bounds = getSegmentBounds({ start: via, end: via }, viaRadius)
        if (doBoundsOverlap(bounds, sweep))
          vias.push({
            x: via.x,
            y: via.y,
            bounds,
            clearance: halfWidth + viaRadius + input.obstacleMargin,
            allowEndpoint: sameConnection,
          })
      }
      if (sameConnection) continue
      const wireGap = Math.max(
        input.obstacleMargin,
        input.route.minTraceClearance ?? 0,
        route.minTraceClearance ?? 0,
      )
      const radius = route.traceThickness / 2
      for (let i = 1; i < route.route.length; i++) {
        const start = route.route[i - 1]!
        const end = route.route[i]!
        if (start.z !== z || end.z !== z) continue
        const gap =
          start.toNextSegmentType === "through_obstacle"
            ? input.obstacleMargin
            : wireGap
        const bounds = getSegmentBounds(
          { start, end },
          radius + (gap - input.obstacleMargin),
        )
        if (doBoundsOverlap(bounds, sweep))
          wires.push({
            start,
            end,
            bounds,
            clearance: halfWidth + radius + gap,
          })
      }
    }
    const geometry = { originals, obstacles, wires, vias }
    layers.set(z, geometry)
    return geometry
  }
}
