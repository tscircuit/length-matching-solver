import { expect, test } from "bun:test"
import sample from "../../fixtures/sample-01/sample-01.srj.json"
import {
  LengthMatchingSolver,
  type LengthMatchingSolverParams,
} from "../../lib"
import { getRouteLength } from "../../lib/route-geometry"
import type { HighDensityRoute } from "../../lib/types"

test("the shorter lane gains length without entering another wire's clearance", () => {
  // SAFETY: The fixture uses a two-lane tuple which the JSON import widens.
  const board = sample as unknown as LengthMatchingSolverParams
  const y = -3.15
  for (const ruleOnLane of [true, false]) {
    for (const fixed of [true, false]) {
      const input = structuredClone(board)
      const lane = input.hdRoutes[1]!
      const blocker: HighDensityRoute = {
        connectionName: "HV",
        traceThickness: 0.15,
        viaDiameter: 0.6,
        route: [-1, 12].map((x) => ({ x, y, z: 0 })),
        vias: [],
      }
      if (ruleOnLane) lane.minTraceClearance = 0.5
      else blocker.minTraceClearance = 0.5
      if (fixed) {
        input.traces = [
          {
            type: "pcb_trace",
            pcb_trace_id: "fixed",
            connection_name: blocker.connectionName,
            minTraceClearance: blocker.minTraceClearance,
            route: blocker.route.map(({ x, y }) => ({
              route_type: "wire",
              x,
              y,
              layer: "top",
              width: blocker.traceThickness,
            })),
          },
        ]
      } else {
        input.hdRoutes.push(blocker)
      }
      const solver = new LengthMatchingSolver(input)
      solver.solve()
      expect(solver.solved).toBe(true)
      const [long, short] = solver.matchedHdRoutes
      expect(getRouteLength(short!)).toBeCloseTo(getRouteLength(long!), 3)
      const closestY = Math.min(...short!.route.map((point) => point.y))
      const gap =
        closestY - y - (short!.traceThickness + blocker.traceThickness) / 2
      expect(gap).toBeGreaterThanOrEqual(0.5 - 1e-7)
    }
  }
})
