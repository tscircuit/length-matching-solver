import { expect, test } from "bun:test"
import { createMeanderGeometryValidator } from "../../../lib/length-matching/geometry-validation"
import type { SegmentCandidate } from "../../../lib/length-matching/internal-types"
import { createMeanderReplacement } from "../../../lib/length-matching/meander-geometry"
import type { HighDensityRoute, SimplifiedPcbTrace } from "../../../lib"

test("reuses the full sweep of both teeth and refreshes copper between fits", (): void => {
  const route: HighDensityRoute = {
    connectionName: "DQ0",
    traceThickness: 0.1,
    viaDiameter: 0.3,
    vias: [],
    route: [
      { x: -4, y: 0, z: 1 },
      { x: 4, y: 0, z: 1 },
    ],
  }
  const candidate: SegmentCandidate = {
    routeIndex: 0,
    segmentIndex: 0,
    segmentLength: 8,
    toothCount: 2,
    toothPitch: 2,
    placement: "balanced",
    heightProfile: "tapered",
    minimumHeight: 0.4,
    maximumDepth: 2,
  }
  // Both blockers have centers outside the sweep. Only their copper edges
  // intrude. The via spans inner1 without starting or ending on that layer.
  const fixed: SimplifiedPcbTrace = {
    type: "pcb_trace",
    pcb_trace_id: "fanout",
    connection_name: "DQ1",
    route: [
      { route_type: "wire", x: 1, y: 2.4, layer: "top", width: 0.1 },
      {
        route_type: "via",
        x: 1,
        y: 2.4,
        from_layer: "top",
        to_layer: "inner2",
        via_diameter: 0.6,
      },
    ],
  }
  const neighbor: HighDensityRoute = {
    ...route,
    connectionName: "DQ2",
    traceThickness: 0.4,
    route: [
      { x: -2, y: -2.3, z: 1 },
      { x: 0, y: -2.3, z: 1 },
    ],
  }
  const input = {
    candidate,
    route,
    routedRoutes: [route, neighbor],
    traces: [fixed],
    obstacles: [],
    obstacleMargin: 0.1,
    layerCount: 4,
  }
  const validate = createMeanderGeometryValidator(input)
  const shallow = createMeanderReplacement({
    ...candidate,
    route,
    toothDepths: [1, 1],
  })
  const negative = createMeanderReplacement({
    ...candidate,
    route,
    toothDepths: [2, 1],
  })
  const positive = createMeanderReplacement({
    ...candidate,
    route,
    toothDepths: [1, 2],
  })
  expect(validate(shallow)).toBe(true)
  expect(validate(negative)).toBe(false)
  expect(validate(positive)).toBe(false)

  // Moving the partner to another layer only frees the negative tooth.
  input.routedRoutes[1] = {
    ...neighbor,
    route: neighbor.route.map((point) => ({ ...point, z: 2 })),
  }
  const refit = createMeanderGeometryValidator(input)
  expect(refit(negative)).toBe(true)
  expect(refit(positive)).toBe(false)
})
