import { describe, expect, test } from "bun:test"
import { DifferentialPairInputError } from "../../lib/differential-pair-post-processing/DifferentialPairInputError"
import { correctLengthSkew } from "../../lib/differential-pair-post-processing/routing/correctLengthSkew"
import { getPlanarRouteLength } from "../../lib/differential-pair-post-processing/routing/getPlanarRouteLength"
import type {
  PairLaneGeometry,
  RoutedPairCandidate,
} from "../../lib/differential-pair-post-processing/routing/types"
import type {
  PcbLayer,
  PcbRoutingObstacleId,
  PcbViaId,
} from "../../lib/differential-pair-post-processing/types"
import { validateDifferentialPairCandidate } from "../../lib/differential-pair-post-processing/validateDifferentialPairCandidate"
import { validateDifferentialPairPostProcessingParams } from "../../lib/differential-pair-post-processing/validateDifferentialPairPostProcessingParams"
import { DifferentialPairDrcChecker } from "../../lib/differential-pair-post-processing/validation/DifferentialPairDrcChecker"
import { getDifferentialPairTestParams } from "./getDifferentialPairTestParams"

const TOP = "top" as PcbLayer

describe("differential-pair skew correction, candidate clearance, and param validation", () => {
  test("correctLengthSkew uses orthogonal tooth normal on mitered corners and supports within-tolerance and multi-segment tuning", () => {
    const resolved = validateDifferentialPairPostProcessingParams({
      ...getDifferentialPairTestParams(),
      minCenterlineSpacing: 0.4,
      maxCenterlineSpacing: 0.8,
    })
    const pair = {
      ...resolved.differentialPairs[0]!,
      maxLengthSkew: 0.01,
    }

    // 1. Mitered corner where start station delta is diagonal (+0.4, +0.4) on a horizontal segment.
    // Positive route is shorter by 0.4mm than negative route.
    const miteredCandidate: RoutedPairCandidate = {
      positiveRoute: [
        {
          route_type: "wire",
          x: -2,
          y: 0.4,
          width: 0.15,
          layer: TOP,
          is_terminal_escape: true,
        },
        { route_type: "wire", x: 0.4, y: 0.4, width: 0.15, layer: TOP },
        { route_type: "wire", x: 4, y: 0.4, width: 0.15, layer: TOP },
        {
          route_type: "wire",
          x: 6,
          y: 0.4,
          width: 0.15,
          layer: TOP,
          is_terminal_escape: true,
        },
      ],
      negativeRoute: [
        {
          route_type: "wire",
          x: -2.4,
          y: 0,
          width: 0.15,
          layer: TOP,
          is_terminal_escape: true,
        },
        { route_type: "wire", x: 0, y: 0, width: 0.15, layer: TOP },
        { route_type: "wire", x: 4, y: 0, width: 0.15, layer: TOP },
        {
          route_type: "wire",
          x: 6,
          y: 0,
          width: 0.15,
          layer: TOP,
          is_terminal_escape: true,
        },
      ],
      pcbVias: [],
    }
    const miteredFixed = correctLengthSkew({
      pair,
      candidate: miteredCandidate,
      params: resolved,
      isCandidateValid: (cand) =>
        Math.abs(
          getPlanarRouteLength(cand.positiveRoute) -
            getPlanarRouteLength(cand.negativeRoute),
        ) <=
        pair.maxLengthSkew + 1e-9,
    })
    expect(miteredFixed).not.toBeNull()
    if (miteredFixed) {
      const peaks = miteredFixed.positiveRoute.filter(
        (pt) => pt.route_type === "wire" && pt.y > 0.4 + 1e-6,
      )
      expect(peaks.length).toBeGreaterThan(0)
      for (let i = 0; i < miteredFixed.positiveRoute.length; i++) {
        const p = miteredFixed.positiveRoute[i]!
        const n = miteredFixed.negativeRoute[i]!
        if (p.route_type === "wire" && n.route_type === "wire") {
          expect(Math.hypot(p.x - n.x, p.y - n.y)).toBeLessThanOrEqual(
            resolved.maxCenterlineSpacing + 1e-6,
          )
        }
      }
      const skew = Math.abs(
        getPlanarRouteLength(miteredFixed.positiveRoute) -
          getPlanarRouteLength(miteredFixed.negativeRoute),
      )
      expect(skew).toBeLessThanOrEqual(pair.maxLengthSkew + 1e-9)
    }

    // 2. Multi-segment skew distribution: each straight segment (length 1.2mm, maxTuningHeight 0.2mm)
    // can add at most ~0.12mm, while total skew is 0.20mm (maxLengthSkew 0.02mm) across two segments.
    const tightParams = validateDifferentialPairPostProcessingParams({
      ...getDifferentialPairTestParams(),
      minCenterlineSpacing: 0.4,
      maxCenterlineSpacing: 0.6,
    })
    const tightPair = {
      ...tightParams.differentialPairs[0]!,
      maxLengthSkew: 0.02,
    }
    const multiSegCandidate: RoutedPairCandidate = {
      positiveRoute: [
        {
          route_type: "wire",
          x: -1,
          y: 0.4,
          width: 0.15,
          layer: TOP,
          is_terminal_escape: true,
        },
        { route_type: "wire", x: 0, y: 0.4, width: 0.15, layer: TOP },
        { route_type: "wire", x: 1.2, y: 0.4, width: 0.15, layer: TOP },
        { route_type: "wire", x: 2.4, y: 0.4, width: 0.15, layer: TOP },
        {
          route_type: "wire",
          x: 3.4,
          y: 0.4,
          width: 0.15,
          layer: TOP,
          is_terminal_escape: true,
        },
      ],
      negativeRoute: [
        {
          route_type: "wire",
          x: -1.2,
          y: 0,
          width: 0.15,
          layer: TOP,
          is_terminal_escape: true,
        },
        { route_type: "wire", x: 0, y: 0, width: 0.15, layer: TOP },
        { route_type: "wire", x: 1.2, y: 0, width: 0.15, layer: TOP },
        { route_type: "wire", x: 2.4, y: 0, width: 0.15, layer: TOP },
        {
          route_type: "wire",
          x: 3.4,
          y: 0,
          width: 0.15,
          layer: TOP,
          is_terminal_escape: true,
        },
      ],
      pcbVias: [],
    }
    const multiSegFixed = correctLengthSkew({
      pair: tightPair,
      candidate: multiSegCandidate,
      params: tightParams,
      isCandidateValid: (cand) =>
        Math.abs(
          getPlanarRouteLength(cand.positiveRoute) -
            getPlanarRouteLength(cand.negativeRoute),
        ) <=
        tightPair.maxLengthSkew + 1e-9,
    })
    expect(multiSegFixed).not.toBeNull()
    if (multiSegFixed) {
      expect(
        Math.abs(
          getPlanarRouteLength(multiSegFixed.positiveRoute) -
            getPlanarRouteLength(multiSegFixed.negativeRoute),
        ),
      ).toBeLessThanOrEqual(tightPair.maxLengthSkew + 1e-9)
    }
  })

  test("validateDifferentialPairCandidate rejects non-adjacent intra-pair copper clearance violations", () => {
    const resolved = validateDifferentialPairPostProcessingParams({
      ...getDifferentialPairTestParams(),
      minCenterlineSpacing: 0.4,
      maxCenterlineSpacing: 0.8,
    })
    const pair = {
      ...resolved.differentialPairs[0]!,
      maxLengthSkew: 1,
    }
    const positiveOriginal = resolved.pcbTraces[0]!
    const negativeOriginal = resolved.pcbTraces[1]!
    const drcChecker = new DifferentialPairDrcChecker(
      resolved,
      positiveOriginal,
      negativeOriginal,
      [],
      resolved.pcbTraces,
      resolved.pcbVias,
    )
    const geometry: PairLaneGeometry = {
      laneOffset: { x: 0, y: 0.25 },
      laneSideSign: 1,
      targetSpacing: 0.5,
      positiveStart: { x: 0, y: 0.5 },
      negativeStart: { x: 0, y: 0 },
      positiveEnd: { x: 2.05, y: -0.05 },
      negativeEnd: { x: 1.55, y: -0.55 },
      startMidpoint: { x: 0, y: 0.25 },
      endMidpoint: { x: 1.8, y: -0.3 },
      startLayer: TOP,
      endLayer: TOP,
      positiveWidth: 0.15,
      negativeWidth: 0.15,
      effectiveMinimumSpacing: 0.4,
    }
    // Every coupled station maintains spacing in [0.5, 0.707] <= 0.8 and valid laneSideSign,
    // yet positive segment 1 endpoint (2.05, -0.05) passes only 0.0707mm from negative segment 0 (2, 0),
    // violating copper clearance (0.15/2 + 0.15/2 + 0.05 = 0.20mm).
    const candidate: RoutedPairCandidate = {
      positiveRoute: [
        { route_type: "wire", x: 0, y: 0.5, width: 0.15, layer: TOP },
        { route_type: "wire", x: 2.5, y: 0.5, width: 0.15, layer: TOP },
        { route_type: "wire", x: 2.05, y: -0.05, width: 0.15, layer: TOP },
      ],
      negativeRoute: [
        { route_type: "wire", x: 0, y: 0, width: 0.15, layer: TOP },
        { route_type: "wire", x: 2, y: 0, width: 0.15, layer: TOP },
        { route_type: "wire", x: 1.55, y: -0.55, width: 0.15, layer: TOP },
      ],
      pcbVias: [],
    }

    const result = validateDifferentialPairCandidate({
      pair,
      params: resolved,
      geometry,
      candidate,
      drcChecker,
    })
    expect(result.status).toBe("failed")
    if (result.status === "failed") {
      expect(result.failure.message).toContain("intra-pair trace clearance")
    }
  })

  test("validateDifferentialPairPostProcessingParams rejects same-layer vias, duplicate via layers, and non-finite obstacle rotation", () => {
    const sameLayerViaParams = getDifferentialPairTestParams()
    sameLayerViaParams.pcbTraces[0]!.route = [
      { route_type: "wire", x: -4, y: 0.25, width: 0.15, layer: TOP },
      { route_type: "via", x: 0, y: 0.25, from_layer: TOP, to_layer: TOP },
      { route_type: "wire", x: 4, y: 0.25, width: 0.15, layer: TOP },
    ]
    expect(() =>
      validateDifferentialPairPostProcessingParams(sameLayerViaParams),
    ).toThrow(DifferentialPairInputError)

    const duplicateViaLayersParams = {
      ...getDifferentialPairTestParams(),
      pcbVias: [
        {
          pcb_via_id: "bad_via" as PcbViaId,
          x: 0,
          y: 2,
          outer_diameter: 0.6,
          hole_diameter: 0.3,
          layers: [TOP, TOP],
        },
      ],
    }
    expect(() =>
      validateDifferentialPairPostProcessingParams(duplicateViaLayersParams),
    ).toThrow(DifferentialPairInputError)

    const nanRotationParams = {
      ...getDifferentialPairTestParams(),
      obstacles: [
        {
          obstacle_id: "bad_rot" as PcbRoutingObstacleId,
          type: "rect" as const,
          layers: [TOP],
          center: { x: 0, y: 0 },
          width: 1,
          height: 1,
          ccwRotationDegrees: Number.NaN,
        },
      ],
    }
    expect(() =>
      validateDifferentialPairPostProcessingParams(nanRotationParams),
    ).toThrow(DifferentialPairInputError)
  })
})
