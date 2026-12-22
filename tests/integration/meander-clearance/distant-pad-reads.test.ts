import { expect, test } from "bun:test"
import { LengthMatchingSolver, type HighDensityRoute } from "../../../lib"
import { getRouteLength } from "../../../lib/route-geometry"

test("scans distant pads once per candidate across depth probes", (): void => {
  const hdRoutes = [8, 10].map(
    (length, index): HighDensityRoute => ({
      connectionName: `DQ${index}`,
      traceThickness: 0.1,
      viaDiameter: 0.3,
      vias: [],
      route: [
        { x: 0, y: index * 3, z: 0 },
        { x: length, y: index * 3, z: 0 },
      ],
    }),
  )
  // Count pad visits so the work limit is independent of machine speed.
  let padReads = 0
  const solver = new LengthMatchingSolver({
    hdRoutes,
    originalConnections: hdRoutes.map(({ connectionName, route }) => ({
      name: connectionName,
      pointsToConnect: route.map(({ x, y }) => ({ x, y, layer: "top" })),
    })),
    differentialPairs: [
      { connectionNames: ["DQ0", "DQ1"], lengthTolerance: 0.01 },
    ],
    maxToothCount: 2,
    obstacles: [
      {
        type: "rect",
        center: { x: -50, y: 0 },
        get width(): number {
          padReads++
          return 0.4
        },
        height: 0.4,
        layers: ["top"],
        connectedTo: [],
      },
    ],
  })
  solver.solve()
  const [first, second] = solver.getOutput().matchedHdRoutes
  const skew = Math.abs(getRouteLength(first!) - getRouteLength(second!))
  expect(skew).toBeLessThanOrEqual(0.01)
  expect(padReads).toBeGreaterThan(0)
  expect(padReads).toBeLessThanOrEqual(solver.iterations)
})
