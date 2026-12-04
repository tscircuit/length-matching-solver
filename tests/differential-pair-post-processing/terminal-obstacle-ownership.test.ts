import { expect, test } from "bun:test"
import { DifferentialPairPostProcessingSolver } from "../../lib"
import type {
  PcbLayer,
  PcbRoutingObstacle,
  PcbRoutingObstacleId,
  PcbTraceForPostProcessing,
} from "../../lib/differential-pair-post-processing/types"
import { getMinimumSegmentDistance } from "../../lib/route-geometry/getMinimumSegmentDistance"
import { getDifferentialPairTestParams } from "./getDifferentialPairTestParams"

test("enforces terminal obstacle ownership, uninflated pad bounds, and layer matching during escape", () => {
  const topLayer = "top" as PcbLayer
  const bottomLayer = "bottom" as PcbLayer
  const segmentIntersectsRect = (
    start: { x: number; y: number },
    end: { x: number; y: number },
    rect: Extract<PcbRoutingObstacle, { type: "rect" }>,
    margin: number,
  ): boolean => {
    const minX = rect.center.x - rect.width / 2 - margin
    const maxX = rect.center.x + rect.width / 2 + margin
    const minY = rect.center.y - rect.height / 2 - margin
    const maxY = rect.center.y + rect.height / 2 + margin
    if (
      (start.x >= minX &&
        start.x <= maxX &&
        start.y >= minY &&
        start.y <= maxY) ||
      (end.x >= minX && end.x <= maxX && end.y >= minY && end.y <= maxY)
    ) {
      return true
    }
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
        ) <= 1e-9,
    )
  }

  const getWireSegmentsOnLayer = (
    trace: PcbTraceForPostProcessing,
    layer: PcbLayer,
  ): Array<{
    start: { x: number; y: number }
    end: { x: number; y: number }
  }> => {
    const segments: Array<{
      start: { x: number; y: number }
      end: { x: number; y: number }
    }> = []
    let previousWire: { x: number; y: number; layer: PcbLayer } | undefined
    for (const point of trace.route) {
      if (point.route_type === "via") {
        previousWire = undefined
      } else if (point.route_type === "wire") {
        if (
          previousWire &&
          previousWire.layer === point.layer &&
          point.layer === layer
        ) {
          segments.push({ start: previousWire, end: point })
        }
        previousWire = point
      }
    }
    return segments
  }

  // 1. Cross-member pad short: positive escape must never intersect negative's pad obstacle.
  const staggeredParams = getDifferentialPairTestParams()
  const staggeredNegStart = staggeredParams.pcbTraces[1]!.route[0]
  if (staggeredNegStart?.route_type !== "wire") {
    throw new Error("Expected negative wire start")
  }
  staggeredNegStart.x = -4.5
  staggeredParams.differentialPairs[0]!.maxLengthSkew = 0.6
  const negativePadObstacle: Extract<PcbRoutingObstacle, { type: "rect" }> = {
    obstacle_id: "negative_start_pad" as PcbRoutingObstacleId,
    type: "rect",
    layers: [topLayer],
    center: { x: -4.5, y: 0.0 },
    width: 0.3,
    height: 0.32,
  }
  staggeredParams.obstacles = [negativePadObstacle]
  const staggeredSolver = new DifferentialPairPostProcessingSolver(
    staggeredParams,
  )
  staggeredSolver.solve()
  const staggeredResult = staggeredSolver.getOutput().pairResults[0]!
  expect(staggeredResult.status).toBe("original_retained")
  if (staggeredResult.status === "original_retained") {
    expect(staggeredResult.failure.category).toBe("obstacle_route_failed")
  }

  // 2. Nearby non-terminal keepout: clearance inflation must not exempt an obstacle
  // whose uninflated body does not contain the terminal point.
  const nearbyKeepout: Extract<PcbRoutingObstacle, { type: "rect" }> = {
    obstacle_id: "nearby_keepout" as PcbRoutingObstacleId,
    type: "rect",
    layers: [topLayer],
    center: { x: -4.75, y: 0.24 },
    width: 0.2,
    height: 0.1,
    clearance: 0.1,
  }
  const nearbyParams = getDifferentialPairTestParams()
  nearbyParams.obstacles = [nearbyKeepout]
  const nearbySolver = new DifferentialPairPostProcessingSolver(nearbyParams)
  nearbySolver.solve()
  const nearbyResult = nearbySolver.getOutput().pairResults[0]!
  expect(nearbyResult.status).toBe("original_retained")
  if (nearbyResult.status === "original_retained") {
    expect(nearbyResult.failure.category).toBe("obstacle_route_failed")
  }

  // 3. Cross-layer obstacle under opposite-layer terminal: a bottom-layer terminal
  // must not exempt a top-layer obstacle that shares its (x, y) coordinates.
  const crossLayerParams = getDifferentialPairTestParams({
    positiveEndLayer: "bottom",
    negativeEndLayer: "bottom",
  })
  const crossPosStart = crossLayerParams.pcbTraces[0]!.route[0]
  const crossPosEnd = crossLayerParams.pcbTraces[0]!.route[1]
  const crossNegStart = crossLayerParams.pcbTraces[1]!.route[0]
  const crossNegEnd = crossLayerParams.pcbTraces[1]!.route[1]
  if (
    crossPosStart?.route_type !== "wire" ||
    crossPosEnd?.route_type !== "wire" ||
    crossNegStart?.route_type !== "wire" ||
    crossNegEnd?.route_type !== "wire"
  ) {
    throw new Error("Expected wire terminals")
  }
  crossPosStart.x = -0.6
  crossNegStart.x = -0.6
  crossPosEnd.x = 0.6
  crossNegEnd.x = 0.6
  const topKeepoutOverBottomEnd: Extract<PcbRoutingObstacle, { type: "rect" }> =
    {
      obstacle_id: "top_keepout_over_bottom_end" as PcbRoutingObstacleId,
      type: "rect",
      layers: [topLayer],
      center: { x: 0.2, y: 0.19 },
      width: 1.0,
      height: 0.1,
    }
  const bottomBlockerLeft: Extract<PcbRoutingObstacle, { type: "rect" }> = {
    obstacle_id: "bottom_blocker_left" as PcbRoutingObstacleId,
    type: "rect",
    layers: [bottomLayer],
    center: { x: -1.5, y: 0 },
    width: 2.6,
    height: 2.0,
  }
  crossLayerParams.obstacles = [topKeepoutOverBottomEnd, bottomBlockerLeft]
  const crossLayerSolver = new DifferentialPairPostProcessingSolver(
    crossLayerParams,
  )
  crossLayerSolver.solve()
  const crossLayerResult = crossLayerSolver.getOutput().pairResults[0]!
  if (crossLayerResult.status === "routed") {
    for (const trace of [
      crossLayerResult.positivePcbTrace,
      crossLayerResult.negativePcbTrace,
    ]) {
      const topSegments = getWireSegmentsOnLayer(trace, topLayer)
      expect(
        topSegments.some((segment) =>
          segmentIntersectsRect(
            segment.start,
            segment.end,
            topKeepoutOverBottomEnd,
            0.14,
          ),
        ),
      ).toBe(false)
    }
  } else {
    expect(crossLayerResult.failure.category).toBe("no_common_layer_route")
  }

  // 4. Positive control: proper non-overlapping pads on each member's own terminals
  // must still route cleanly out of their pads (both direct and escaped terminals).
  const ownPadsParams = getDifferentialPairTestParams()
  ownPadsParams.obstacles = [
    {
      obstacle_id: "pos_start_pad" as PcbRoutingObstacleId,
      type: "rect",
      layers: [topLayer],
      center: { x: -5, y: 0.15 },
      width: 0.12,
      height: 0.12,
    },
    {
      obstacle_id: "neg_start_pad" as PcbRoutingObstacleId,
      type: "rect",
      layers: [topLayer],
      center: { x: -5, y: -0.15 },
      width: 0.12,
      height: 0.12,
    },
    {
      obstacle_id: "pos_end_pad" as PcbRoutingObstacleId,
      type: "rect",
      layers: [topLayer],
      center: { x: 5, y: 0.15 },
      width: 0.12,
      height: 0.12,
    },
    {
      obstacle_id: "neg_end_pad" as PcbRoutingObstacleId,
      type: "rect",
      layers: [topLayer],
      center: { x: 5, y: -0.15 },
      width: 0.12,
      height: 0.12,
    },
  ]
  const ownPadsSolver = new DifferentialPairPostProcessingSolver(ownPadsParams)
  ownPadsSolver.solve()
  expect(ownPadsSolver.getOutput().pairResults[0]?.status).toBe("routed")

  const escapedPadsParams = getDifferentialPairTestParams()
  const escapedPosStart = escapedPadsParams.pcbTraces[0]!.route[0]
  const escapedNegStart = escapedPadsParams.pcbTraces[1]!.route[0]
  if (
    escapedPosStart?.route_type !== "wire" ||
    escapedNegStart?.route_type !== "wire"
  ) {
    throw new Error("Expected wire starts")
  }
  escapedPosStart.y = 0.4
  escapedNegStart.y = -0.4
  escapedPadsParams.obstacles = [
    {
      obstacle_id: "escaped_pos_start_pad" as PcbRoutingObstacleId,
      type: "rect",
      layers: [topLayer],
      center: { x: -5, y: 0.4 },
      width: 0.3,
      height: 0.3,
    },
    {
      obstacle_id: "escaped_neg_start_pad" as PcbRoutingObstacleId,
      type: "rect",
      layers: [topLayer],
      center: { x: -5, y: -0.4 },
      width: 0.3,
      height: 0.3,
    },
  ]
  const escapedPadsSolver = new DifferentialPairPostProcessingSolver(
    escapedPadsParams,
  )
  escapedPadsSolver.solve()
  expect(escapedPadsSolver.getOutput().pairResults[0]?.status).toBe("routed")
})
