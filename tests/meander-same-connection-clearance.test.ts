import { expect, test } from "bun:test"
import { LengthMatchingSolver, type LengthMatchingSolverParams } from "../lib"
import { isCandidateGeometryValid } from "../lib/length-matching/geometry-validation"
import {
  getMinimumSegmentDistance,
  getRouteLength,
} from "../lib/route-geometry"
import type { HighDensityRoute } from "../lib/types"

test("prevents meanders from colliding with non-adjacent segments of the same route", () => {
  const params: LengthMatchingSolverParams = {
    originalConnections: [
      {
        name: "diff_p",
        pointsToConnect: [
          { x: 0, y: 0, layer: "top" },
          { x: 6, y: 0.8, layer: "top" },
        ],
      },
      {
        name: "diff_n",
        pointsToConnect: [
          { x: 0, y: -8, layer: "top" },
          { x: 22, y: -8, layer: "top" },
        ],
      },
    ],
    differentialPairs: [
      {
        connectionNames: ["diff_p", "diff_n"],
        lengthTolerance: 0.05,
      },
    ],
    hdRoutes: [
      {
        connectionName: "diff_p",
        traceThickness: 0.15,
        viaDiameter: 0.3,
        vias: [],
        route: [
          { x: 0, y: 0, z: 0 },
          { x: 12, y: 0, z: 0 },
          { x: 12, y: 0.8, z: 0 },
          { x: 6, y: 0.8, z: 0 },
        ],
      },
      {
        connectionName: "diff_n",
        traceThickness: 0.15,
        viaDiameter: 0.3,
        vias: [],
        route: [
          { x: 0, y: -8, z: 0 },
          { x: 22, y: -8, z: 0 },
        ],
      },
    ],
    obstacles: [],
    bounds: { minX: -2, maxX: 24, minY: -12, maxY: 6 },
    layerCount: 2,
    obstacleMargin: 0.15,
  }

  const solver = new LengthMatchingSolver(params)
  solver.solve()

  expect(solver.solved).toBe(true)
  const matchedP = solver.matchedHdRoutes[0]!
  expect(getRouteLength(matchedP)).toBeCloseTo(
    getRouteLength(solver.matchedHdRoutes[1]!),
    2,
  )

  // The meander on the bottom leg [(0,0)->(12,0)] must stay clear of the
  // parallel return leg [(12,0.8)->(6,0.8)] by traceThickness + obstacleMargin.
  const minRequiredClearance = matchedP.traceThickness + 0.15
  const returnLegStart = matchedP.route[matchedP.route.length - 2]!
  const returnLegEnd = matchedP.route[matchedP.route.length - 1]!
  // Exclude the final two original segments (vertical jog + return leg)
  for (let i = 0; i < matchedP.route.length - 3; i++) {
    const segStart = matchedP.route[i]!
    const segEnd = matchedP.route[i + 1]!
    const distance = getMinimumSegmentDistance(
      segStart,
      segEnd,
      returnLegStart,
      returnLegEnd,
    )
    expect(distance).toBeGreaterThanOrEqual(minRequiredClearance - 1e-6)
  }
})

test("rejects meanders colliding with another routed branch of the same connection", () => {
  const primaryBranch: HighDensityRoute = {
    connectionName: "sig_mst0",
    rootConnectionName: "sig",
    traceThickness: 0.15,
    viaDiameter: 0.3,
    vias: [],
    route: [
      { x: 0, y: 0, z: 0 },
      { x: 10, y: 0, z: 0 },
    ],
  }
  const siblingBranch: HighDensityRoute = {
    connectionName: "sig_mst1",
    rootConnectionName: "sig",
    traceThickness: 0.15,
    viaDiameter: 0.3,
    vias: [],
    route: [
      { x: 2, y: 0.8, z: 0 },
      { x: 8, y: 0.8, z: 0 },
    ],
  }

  const crossingMeander = [
    { x: 0, y: 0, z: 0 },
    { x: 4, y: 0, z: 0 },
    { x: 4, y: 1.5, z: 0 },
    { x: 6, y: 1.5, z: 0 },
    { x: 6, y: 0, z: 0 },
    { x: 10, y: 0, z: 0 },
  ]

  expect(
    isCandidateGeometryValid({
      route: primaryBranch,
      meanderPoints: crossingMeander,
      routedRoutes: [primaryBranch, siblingBranch],
      obstacles: [],
      layerCount: 2,
      obstacleMargin: 0.15,
    }),
  ).toBe(false)
})
