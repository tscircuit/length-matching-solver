import { expect, test } from "bun:test"
import { DifferentialPairPostProcessingSolver } from "../../lib"
import type {
  PcbLayer,
  PcbViaId,
  SourceTraceId,
} from "../../lib/differential-pair-post-processing/types"
import { getDifferentialPairTestParams } from "./getDifferentialPairTestParams"

test("includes inner layers on paired vias and replaces source_trace_id vias", () => {
  const solverInput = getDifferentialPairTestParams({
    positiveEndLayer: "bottom",
    negativeEndLayer: "bottom",
    obstacles: [
      {
        obstacle_id: "inner1_blocker",
        type: "rect",
        layers: ["inner1"],
        center: { x: 0, y: 0 },
        width: 11,
        height: 1.6,
      },
    ],
  })
  solverInput.layerCount = 4
  solverInput.pcbVias = [
    {
      pcb_via_id: "existing_positive_via" as PcbViaId,
      x: 0,
      y: 0.15,
      outer_diameter: 0.2,
      hole_diameter: 0.1,
      layers: ["top", "inner1", "inner2", "bottom"] as PcbLayer[],
      source_trace_id: "source_trace_positive" as SourceTraceId,
    },
  ]

  const solver = new DifferentialPairPostProcessingSolver(solverInput)
  solver.solve()

  const pairResult = solver.getOutput().pairResults[0]
  expect(pairResult?.status).toBe("routed")
  if (pairResult?.status !== "routed") {
    throw new Error("Expected the pair to route around the inner1 obstacle")
  }

  expect(pairResult.pcbVias).toHaveLength(2)
  for (const pcbVia of pairResult.pcbVias) {
    expect(pcbVia.layers).toEqual([
      "top",
      "inner1",
      "inner2",
      "bottom",
    ] as PcbLayer[])
    expect(Math.abs(pcbVia.y) > 0.95 || Math.abs(pcbVia.x) > 5.65).toBe(true)
  }

  const remainingViaCenters = (solver.visualize().circles ?? []).map(
    (circle) => circle.center,
  )
  expect(remainingViaCenters).toHaveLength(2)
})
