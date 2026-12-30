import { getObstacleLayerIndexes } from "../../obstacles/getObstacleLayerIndexes"
import { getMinimumSegmentDistance } from "../../route-geometry"
import type { Obstacle, SimplifiedPcbTrace } from "../../types"
import type { CopperSegment, CopperVia, Point } from "../model/internal-types"
import { getTraceCopperGeometry } from "../model/getTraceCopperGeometry"
import type { CoupledPathPoint } from "../routing/types"
import { getWireClearance } from "./getWireClearance"
import { getLayerIndex } from "./getLayerIndex"
import { getTransitionLayers } from "./getTransitionLayers"
import { segmentTouchesInflatedObstacle } from "./segmentTouchesInflatedObstacle"

export type SearchGeometryValidator = {
  isEdgeValid: (start: CoupledPathPoint, end: CoupledPathPoint) => boolean
  isTerminalFanoutValid: (
    station: CoupledPathPoint,
    direction: Point,
    terminal: "start" | "end",
  ) => boolean
  isViaValid: (
    point: CoupledPathPoint,
    toLayer: string,
    direction: Point,
  ) => boolean
}

/** Build a conservative, reusable collision checker for coupled spine search. */
export const createSearchGeometryValidator = (input: {
  immutableTraces: SimplifiedPcbTrace[]
  obstacles: Obstacle[]
  bounds: { minX: number; maxX: number; minY: number; maxY: number }
  layerCount: number
  minTraceToPadEdgeClearance?: number
  start: CoupledPathPoint
  end: CoupledPathPoint
  firstConnectionName: string
  secondConnectionName: string
  firstStartTerminal: Point
  firstEndTerminal: Point
  secondStartTerminal: Point
  secondEndTerminal: Point
  firstTrace?: SimplifiedPcbTrace
  secondTrace?: SimplifiedPcbTrace
  firstWidth: number
  secondWidth: number
  firstViaDiameter: number
  secondViaDiameter: number
  centerlineSpacing: number
  side: 1 | -1
  terminalFanout?: boolean
  terminalMiterMargin?: number
}): SearchGeometryValidator => {
  // Each lane keeps the same width and clearance for the entire search.
  type FixedSegment = {
    start: Point
    end: Point
    width: number
    minX: number
    maxX: number
    minY: number
    maxY: number
    firstDistance: number
    secondDistance: number
  }
  const immutableSegmentsByLayer = Array.from(
    { length: input.layerCount },
    (): FixedSegment[] => [],
  )
  const immutableVias: CopperVia[] = []
  for (const trace of input.immutableTraces) {
    const copper = getTraceCopperGeometry(trace, input.layerCount)
    immutableVias.push(...copper.vias)
    for (const other of copper.segments) {
      const { start, end, width } = other
      const required = (
        name: string,
        laneWidth: number,
        lane?: SimplifiedPcbTrace,
      ): number =>
        laneWidth / 2 +
        width / 2 +
        getWireClearance(
          lane?.rootConnectionName ?? name,
          lane?.minTraceClearance,
          other,
          Math.max(laneWidth, width),
        )
      const layerIndex = getLayerIndex(other.layer, input.layerCount)
      immutableSegmentsByLayer[layerIndex]!.push({
        start,
        end,
        width,
        minX: Math.min(start.x, end.x),
        maxX: Math.max(start.x, end.x),
        minY: Math.min(start.y, end.y),
        maxY: Math.max(start.y, end.y),
        firstDistance: required(
          input.firstConnectionName,
          input.firstWidth,
          input.firstTrace,
        ),
        secondDistance: required(
          input.secondConnectionName,
          input.secondWidth,
          input.secondTrace,
        ),
      })
    }
  }
  const obstaclesByLayer = Array.from(
    { length: input.layerCount },
    (): { obstacle: Obstacle; halfExtent: number }[] => [],
  )
  const widestLane = Math.max(input.firstWidth, input.secondWidth)
  const maxInflation =
    widestLane / 2 + (input.minTraceToPadEdgeClearance ?? widestLane)
  for (const obstacle of input.obstacles) {
    const halfExtent = Math.hypot(
      obstacle.width / 2 + maxInflation,
      obstacle.height / 2 + maxInflation,
    )
    for (const layer of getObstacleLayerIndexes(obstacle, input.layerCount)) {
      obstaclesByLayer[layer]!.push({ obstacle, halfExtent })
    }
  }
  const samePoint = (left: Point, right: Point): boolean =>
    Math.hypot(left.x - right.x, left.y - right.y) <= 1e-8
  const pointToSegmentDistance = (
    point: Point,
    start: Point,
    end: Point,
  ): number => {
    const dx = end.x - start.x
    const dy = end.y - start.y
    const squared = dx * dx + dy * dy
    const t =
      squared === 0
        ? 0
        : Math.max(
            0,
            Math.min(
              1,
              ((point.x - start.x) * dx + (point.y - start.y) * dy) / squared,
            ),
          )
    return Math.hypot(point.x - start.x - dx * t, point.y - start.y - dy * t)
  }
  const obstacleContains = (
    point: Point,
    obstacle: Obstacle,
    inflation: number,
  ): boolean => {
    const radians = (-(obstacle.ccwRotationDegrees ?? 0) * Math.PI) / 180
    const dx = point.x - obstacle.center.x
    const dy = point.y - obstacle.center.y
    const x = dx * Math.cos(radians) - dy * Math.sin(radians)
    const y = dx * Math.sin(radians) + dy * Math.cos(radians)
    return (
      Math.abs(x) <= obstacle.width / 2 + inflation &&
      Math.abs(y) <= obstacle.height / 2 + inflation
    )
  }
  const laneSegments = (
    start: CoupledPathPoint,
    end: CoupledPathPoint,
  ): CopperSegment[] => {
    const length = Math.hypot(end.x - start.x, end.y - start.y)
    if (length === 0) return []
    const normal = {
      x:
        ((-(end.y - start.y) / length) * input.side * input.centerlineSpacing) /
        2,
      y:
        (((end.x - start.x) / length) * input.side * input.centerlineSpacing) /
        2,
    }
    const isStartTerminal = samePoint(start, input.start)
    const isEndTerminal = samePoint(end, input.end)
    const terminal: CopperSegment["terminal"] = !input.terminalFanout
      ? null
      : isStartTerminal && isEndTerminal
        ? "both"
        : isStartTerminal
          ? "start"
          : isEndTerminal
            ? "end"
            : null
    const firstStart =
      isStartTerminal && input.terminalFanout
        ? input.firstStartTerminal
        : { x: start.x + normal.x, y: start.y + normal.y }
    const firstEnd =
      isEndTerminal && input.terminalFanout
        ? input.firstEndTerminal
        : { x: end.x + normal.x, y: end.y + normal.y }
    const secondStart =
      isStartTerminal && input.terminalFanout
        ? input.secondStartTerminal
        : { x: start.x - normal.x, y: start.y - normal.y }
    const secondEnd =
      isEndTerminal && input.terminalFanout
        ? input.secondEndTerminal
        : { x: end.x - normal.x, y: end.y - normal.y }
    return [
      {
        start: firstStart,
        end: firstEnd,
        layer: start.layer,
        width: input.firstWidth,
        connectionName: input.firstConnectionName,
        terminal,
      },
      {
        start: secondStart,
        end: secondEnd,
        layer: start.layer,
        width: input.secondWidth,
        connectionName: input.secondConnectionName,
        terminal,
      },
    ]
  }
  const terminalFanoutSegments = (
    station: CoupledPathPoint,
    direction: Point,
    terminal: "start" | "end",
  ): [CopperSegment, CopperSegment] => {
    const directionLength = Math.hypot(direction.x, direction.y)
    if (directionLength <= 1e-10)
      throw new Error(
        "PostProcessingSolver: cannot orient terminal fanout on a zero-length spine",
      )
    const normal = {
      x:
        ((-direction.y / directionLength) *
          input.side *
          input.centerlineSpacing) /
        2,
      y:
        ((direction.x / directionLength) *
          input.side *
          input.centerlineSpacing) /
        2,
    }
    const terminals =
      terminal === "start"
        ? [input.firstStartTerminal, input.secondStartTerminal]
        : [input.firstEndTerminal, input.secondEndTerminal]
    const widths = [input.firstWidth, input.secondWidth]
    const connectionNames = [
      input.firstConnectionName,
      input.secondConnectionName,
    ]
    return terminals.map((terminalPoint, lane) => {
      const polarity = lane === 0 ? 1 : -1
      const lanePoint = {
        x: station.x + normal.x * polarity,
        y: station.y + normal.y * polarity,
      }
      return {
        start: terminal === "start" ? terminalPoint : lanePoint,
        end: terminal === "start" ? lanePoint : terminalPoint,
        layer: station.layer,
        width: widths[lane]!,
        connectionName: connectionNames[lane]!,
        terminal,
      }
    }) as [CopperSegment, CopperSegment]
  }
  const terminalFanoutIsClear = (
    station: CoupledPathPoint,
    direction: Point,
    terminal: "start" | "end",
  ): boolean => {
    const segments = terminalFanoutSegments(station, direction, terminal)
    const stationPoints = segments.map((segment) =>
      terminal === "start" ? segment.end : segment.start,
    )
    return (
      segments.every(segmentIsClear) &&
      stationPoints.every((point, lane) =>
        obstaclesByLayer[getLayerIndex(station.layer, input.layerCount)]!.every(
          ({ obstacle }) =>
            !obstacleContains(
              point,
              obstacle,
              segments[lane]!.width * 1.5 + (input.terminalMiterMargin ?? 0),
            ),
        ),
      ) &&
      getMinimumSegmentDistance(
        segments[0].start,
        segments[0].end,
        segments[1].start,
        segments[1].end,
      ) >=
        segments[0].width / 2 + segments[1].width / 2 - 1e-7
    )
  }
  const segmentIsClear = (segment: CopperSegment): boolean => {
    const radius = segment.width / 2
    const inflation =
      radius + (input.minTraceToPadEdgeClearance ?? segment.width)
    const layerIndex = getLayerIndex(segment.layer, input.layerCount)
    const segmentMinX = Math.min(segment.start.x, segment.end.x)
    const segmentMaxX = Math.max(segment.start.x, segment.end.x)
    const segmentMinY = Math.min(segment.start.y, segment.end.y)
    const segmentMaxY = Math.max(segment.start.y, segment.end.y)
    for (const point of [segment.start, segment.end]) {
      if (
        point.x - radius < input.bounds.minX ||
        point.x + radius > input.bounds.maxX ||
        point.y - radius < input.bounds.minY ||
        point.y + radius > input.bounds.maxY
      )
        return false
    }
    for (const { obstacle, halfExtent } of obstaclesByLayer[layerIndex]!) {
      if (
        segmentMaxX < obstacle.center.x - halfExtent ||
        segmentMinX > obstacle.center.x + halfExtent ||
        segmentMaxY < obstacle.center.y - halfExtent ||
        segmentMinY > obstacle.center.y + halfExtent
      )
        continue
      const [startTerminal, endTerminal] =
        segment.connectionName === input.firstConnectionName
          ? [input.firstStartTerminal, input.firstEndTerminal]
          : [input.secondStartTerminal, input.secondEndTerminal]
      const progressesOutOfStart =
        obstacleContains(startTerminal, obstacle, 0) &&
        (obstacleContains(segment.start, obstacle, inflation) ||
          obstacleContains(segment.end, obstacle, inflation)) &&
        Math.hypot(
          segment.end.x - startTerminal.x,
          segment.end.y - startTerminal.y,
        ) >=
          Math.hypot(
            segment.start.x - startTerminal.x,
            segment.start.y - startTerminal.y,
          )
      const progressesIntoEnd =
        obstacleContains(endTerminal, obstacle, 0) &&
        (obstacleContains(segment.start, obstacle, inflation) ||
          obstacleContains(segment.end, obstacle, inflation)) &&
        Math.hypot(
          segment.end.x - endTerminal.x,
          segment.end.y - endTerminal.y,
        ) <=
          Math.hypot(
            segment.start.x - endTerminal.x,
            segment.start.y - endTerminal.y,
          )
      const exitsConnectedTerminal =
        obstacle.connectedTo.includes(segment.connectionName) &&
        (progressesOutOfStart || progressesIntoEnd)
      if (exitsConnectedTerminal) continue
      if (segmentTouchesInflatedObstacle(segment, obstacle, inflation))
        return false
    }
    const first = segment.connectionName === input.firstConnectionName
    for (const other of immutableSegmentsByLayer[layerIndex]!) {
      const required = first ? other.firstDistance : other.secondDistance
      if (
        segmentMaxX + required < other.minX ||
        segmentMinX - required > other.maxX ||
        segmentMaxY + required < other.minY ||
        segmentMinY - required > other.maxY
      )
        continue
      if (
        getMinimumSegmentDistance(
          segment.start,
          segment.end,
          other.start,
          other.end,
        ) < required
      )
        return false
    }
    for (const via of immutableVias) {
      if (!via.layers.includes(segment.layer)) continue
      if (
        pointToSegmentDistance(via, segment.start, segment.end) <
        segment.width / 2 + via.diameter / 2 + segment.width
      )
        return false
    }
    return true
  }
  const viaIsClear = (via: CopperVia): boolean => {
    const radius = via.diameter / 2
    if (
      via.x - radius < input.bounds.minX ||
      via.x + radius > input.bounds.maxX ||
      via.y - radius < input.bounds.minY ||
      via.y + radius > input.bounds.maxY
    )
      return false
    for (const layer of via.layers) {
      const layerIndex = getLayerIndex(layer, input.layerCount)
      for (const { obstacle } of obstaclesByLayer[layerIndex]!) {
        const exitsConnectedTerminal =
          via.terminal !== null &&
          obstacle.connectedTo.includes(via.connectionName) &&
          obstacleContains(via, obstacle, 0)
        if (
          !exitsConnectedTerminal &&
          obstacleContains(via, obstacle, radius + via.diameter)
        )
          return false
      }
      for (const segment of immutableSegmentsByLayer[layerIndex]!) {
        const required =
          radius + segment.width / 2 + Math.max(via.diameter, segment.width)
        if (pointToSegmentDistance(via, segment.start, segment.end) < required)
          return false
      }
    }
    for (const other of immutableVias) {
      if (!other.layers.some((layer) => via.layers.includes(layer))) continue
      const required =
        radius + other.diameter / 2 + Math.max(via.diameter, other.diameter)
      if (Math.hypot(via.x - other.x, via.y - other.y) < required) return false
    }
    return true
  }

  return {
    isEdgeValid: (start, end) => {
      if (
        start.layer !== end.layer ||
        !laneSegments(start, end).every(segmentIsClear)
      )
        return false
      if (input.terminalFanout || input.terminalMiterMargin === undefined)
        return true
      const direction = { x: end.x - start.x, y: end.y - start.y }
      if (
        samePoint(start, input.start) &&
        !terminalFanoutIsClear(start, direction, "start")
      )
        return false
      if (
        samePoint(end, input.end) &&
        !terminalFanoutIsClear(end, direction, "end")
      )
        return false
      return true
    },
    isTerminalFanoutValid: terminalFanoutIsClear,
    isViaValid: (point, toLayer, direction) => {
      const directionLength = Math.hypot(direction.x, direction.y)
      if (directionLength <= 1e-10)
        throw new Error(
          "PostProcessingSolver: cannot orient a coupled via on a zero-length spine",
        )
      const layers = getTransitionLayers(point.layer, toLayer, input.layerCount)
      const normal = {
        x:
          ((-direction.y / directionLength) *
            input.side *
            input.centerlineSpacing) /
          2,
        y:
          ((direction.x / directionLength) *
            input.side *
            input.centerlineSpacing) /
          2,
      }
      const terminal = samePoint(point, input.start)
        ? "start"
        : samePoint(point, input.end)
          ? "end"
          : null
      const laneVias: CopperVia[] = [
        {
          x: point.x + normal.x,
          y: point.y + normal.y,
          layers,
          diameter: input.firstViaDiameter,
          connectionName: input.firstConnectionName,
          terminal,
        },
        {
          x: point.x - normal.x,
          y: point.y - normal.y,
          layers,
          diameter: input.secondViaDiameter,
          connectionName: input.secondConnectionName,
          terminal,
        },
      ]
      return laneVias.every(viaIsClear)
    },
  }
}
