import { expect, test } from "bun:test"
import { isCandidateGeometryValid } from "../lib/length-matching/validation/isCandidateGeometryValid"
import type { HighDensityRoute, Obstacle } from "../lib/types"

test("isCandidateGeometryValid rotates obstacles by ccwRotationDegrees", () => {
  const rotatedPad: Obstacle = {
    type: "rect",
    center: { x: 2, y: 1.2 },
    width: 0.4,
    height: 3.0,
    ccwRotationDegrees: 90,
    layers: ["top"],
    connectedTo: ["OTHER"],
  }
  const route: HighDensityRoute = {
    connectionName: "SIG",
    traceThickness: 0.15,
    viaDiameter: 0.4,
    vias: [],
    route: [
      { x: 0, y: 0, z: 0 },
      { x: 4, y: 0, z: 0 },
    ],
  }

  expect(
    isCandidateGeometryValid({
      route,
      meanderPoints: [
        { x: 0, y: 0, z: 0 },
        { x: 0.8, y: 0, z: 0 },
        { x: 0.8, y: 1.3, z: 0 },
        { x: 4, y: 0, z: 0 },
      ],
      routedRoutes: [],
      obstacles: [rotatedPad],
      layerCount: 2,
      obstacleMargin: 0.15,
    }),
  ).toBe(false)

  expect(
    isCandidateGeometryValid({
      route,
      meanderPoints: [
        { x: 0, y: 2.2, z: 0 },
        { x: 4, y: 2.2, z: 0 },
      ],
      routedRoutes: [],
      obstacles: [rotatedPad],
      layerCount: 2,
      obstacleMargin: 0.15,
    }),
  ).toBe(true)
})
