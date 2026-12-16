import { expect, test } from "bun:test"
import {
  type HighDensityRoute,
  type Obstacle,
  PostProcessingSolver,
} from "../../../lib"
import { buildObstacleGraphics } from "../../../lib/length-matching/visualization/build-obstacle-graphics"
import { buildRouteGraphics } from "../../../lib/length-matching/visualization/build-route-graphics"
import { createLengthMatchingColorTheme } from "../../../lib/length-matching/visualization/color-theme"
import type { LengthMatchingGraphics } from "../../../lib/length-matching/visualization/types"
import { getRouteLength } from "../../../lib/route-geometry"

test("couples a pair between two SOIC-8 chips that face the same way", async (): Promise<void> => {
  // DP and DM are pins 1 and 2 of both chips, as captured from Pipeline9.
  const createRoute = (
    connectionName: string,
    pinY: number,
  ): HighDensityRoute => ({
    connectionName,
    traceThickness: 0.15,
    viaDiameter: 0.3,
    vias: [],
    route: [
      { x: -11.15, y: pinY, z: 0 },
      { x: -10.65, y: pinY + 0.5, z: 0 },
      { x: 6.35, y: pinY + 0.5, z: 0 },
      { x: 6.85, y: pinY, z: 0 },
    ],
  })
  const obstacles = [-9, 9].flatMap((chipX) =>
    [1.905, 0.635, -0.635, -1.905].flatMap((y, row) =>
      [-2.15, 2.15].map(
        (pinX): Obstacle => ({
          type: "rect",
          layers: ["top"],
          center: { x: chipX + pinX, y },
          width: 1,
          height: 0.6,
          connectedTo: pinX < 0 && row < 2 ? [["DP", "DM"][row]!] : [],
        }),
      ),
    ),
  )
  const bounds = { minX: -14, maxX: 14, minY: -6, maxY: 6 }
  const solver = new PostProcessingSolver({
    hdRoutes: [createRoute("DP", 1.905), createRoute("DM", 0.635)],
    differentialPairs: [
      { connectionNames: ["DP", "DM"], lengthTolerance: 0.1 },
    ],
    obstacles,
    bounds,
    layerCount: 4,
    minTraceToPadEdgeClearance: 0.1,
  })
  solver.solve()
  const { hdRoutes, postProcessingErrors } = solver.getOutput()
  expect(postProcessingErrors).toEqual([])
  const [dpLength, dmLength] = hdRoutes.map(getRouteLength)
  expect(Math.abs(dpLength! - dmLength!)).toBeLessThanOrEqual(0.1)

  const theme = createLengthMatchingColorTheme({
    DP: "#1d4ed8",
    DM: "#9333ea",
  })
  const graphics: LengthMatchingGraphics = {
    lines: [],
    points: [],
    rects: [],
    circles: [],
  }
  buildObstacleGraphics({ obstacles, bounds, layerCount: 4, theme, graphics })
  buildRouteGraphics({ routes: hdRoutes, theme, graphics })
  await expect({
    ...graphics,
    coordinateSystem: "cartesian",
    texts: [
      {
        x: 0,
        y: bounds.maxY + 1,
        text: `Expected: 2 wires from U1 to U2. Returned: ${hdRoutes.length}`,
        fontSize: 1,
        color: hdRoutes.length === 2 ? "#166534" : "#b91c1c",
      },
      { x: -9, y: 0, text: "U1", fontSize: 1 },
      { x: 9, y: 0, text: "U2", fontSize: 1 },
    ],
  }).toMatchGraphicsSvg(import.meta.path, { backgroundColor: "white" })
})
