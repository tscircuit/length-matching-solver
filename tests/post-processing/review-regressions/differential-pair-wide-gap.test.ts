import { expect, test } from "bun:test"
import type { SimplifiedPcbTrace } from "../../../lib"
import { FortyFiveDegreeSimplificationSolver } from "../../../lib/post-processing/solvers/FortyFiveDegreeSimplificationSolver"

test("keeps a rerouted pair with a 1.25 mm gap", () => {
  const createTrace = (
    connectionName: string,
    y: number,
  ): SimplifiedPcbTrace => ({
    type: "pcb_trace",
    pcb_trace_id: `trace_${connectionName}`,
    connection_name: connectionName,
    route: [0, 2, 8, 10].map((x) => ({
      route_type: "wire",
      x,
      y,
      width: 0.15,
      layer: "top",
    })),
  })
  const solver = new FortyFiveDegreeSimplificationSolver({
    traces: [createTrace("P", 1.4), createTrace("N", 0)],
    reroutedPairs: [{ connectionNames: ["P", "N"], lengthTolerance: 0.1 }],
    obstacles: [],
    bounds: { minX: -1, maxX: 11, minY: -1, maxY: 3 },
    layerCount: 2,
  })

  // BUG: the pair is valid, but the solver throws and returns no wires.
  expect(() => solver.solve()).toThrow("produced invalid complete copper")
  expect(solver.visualize()).toMatchGraphicsSvg(import.meta.path)
})
