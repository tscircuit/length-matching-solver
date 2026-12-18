import type { CandidateGeometryContext } from "../geometry/validateCandidateGeometry"
import type { ParsedTrace, Point } from "../model/internal-types"

export type CoupledPathPoint = Point & { layer: string }

export type CompositeGridConfig = {
  innerGridStep: number
  outerGridStep: number
  outerPerimeterWidth: number
}

export type CoupledPathSearchInput = {
  start: CoupledPathPoint
  end: CoupledPathPoint
  bounds: { minX: number; maxX: number; minY: number; maxY: number }
  layerCount: number
  grid: CompositeGridConfig
  isEdgeValid: (start: CoupledPathPoint, end: CoupledPathPoint) => boolean
  isViaValid: (
    point: CoupledPathPoint,
    toLayer: string,
    direction: Point,
  ) => boolean
}

export type FanoutBends = { start?: Point[]; end?: Point[] }

export type PreparedPair = {
  first: ParsedTrace
  second: ParsedTrace
  reverseSecond: boolean
  terminalFanout: boolean
  context: CandidateGeometryContext
  attempts: Array<{
    bends?: FanoutBends
    edgeGap: number
    side: 1 | -1
    input: CoupledPathSearchInput
  }>
}
