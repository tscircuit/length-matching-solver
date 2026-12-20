import { expect, test } from "bun:test"
import { CoupledPathSearchQueue } from "../../lib/differential-pair-post-processing/routing/CoupledPathSearchQueue"
import type { CoupledPathSearchState } from "../../lib/differential-pair-post-processing/routing/types"
import { parseSimplifiedPcbTrace } from "../../lib/post-processing/model/parseSimplifiedPcbTrace"
import { createPostProcessingVisualization } from "../../lib/post-processing/visualization/createPostProcessingVisualization"
import type { SimplifiedPcbTrace } from "../../lib/types"

test("CoupledPathSearchQueue pops equal-score states in deterministic tie-break order", () => {
  const queue = new CoupledPathSearchQueue()
  const gridXs = [3, 1, 2, 0, 5, 4]
  for (const gridX of gridXs) {
    queue.push({
      x: gridX,
      y: 0,
      gridX,
      gridY: 0,
      layer: "top" as CoupledPathSearchState["layer"],
      viaPairCount: 0,
      pathLength: 1,
      score: 10,
      directionIndex: 0,
    })
  }

  const poppedOrder: number[] = []
  while (queue.length > 0) {
    poppedOrder.push(queue.pop()!.gridX)
  }

  expect(poppedOrder).toEqual([0, 1, 2, 3, 4, 5])
})

test("parseSimplifiedPcbTrace marks displaced trailing vias as end terminals", () => {
  const trace: SimplifiedPcbTrace = {
    type: "pcb_trace",
    pcb_trace_id: "trace_trailing_via",
    connection_name: "SIG_P",
    route: [
      { route_type: "wire", x: 0, y: 0, width: 0.2, layer: "top" },
      { route_type: "wire", x: 5, y: 0, width: 0.2, layer: "top" },
      {
        route_type: "via",
        x: 8,
        y: 0,
        from_layer: "top",
        to_layer: "bottom",
        via_diameter: 0.4,
      },
    ],
  }

  const parsed = parseSimplifiedPcbTrace(trace, 2)
  expect(parsed.vias).toHaveLength(1)
  expect(parsed.vias[0]!.terminal).toBe("end")
})

test("createPostProcessingVisualization draws wire-to-via runs and bidirectional via transitions", () => {
  const trace: SimplifiedPcbTrace = {
    type: "pcb_trace",
    pcb_trace_id: "trace_bidir_via",
    connection_name: "SIG_N",
    route: [
      { route_type: "wire", x: 0, y: 0, width: 0.2, layer: "bottom" },
      {
        route_type: "via",
        x: 4,
        y: 0,
        from_layer: "top",
        to_layer: "bottom",
        via_diameter: 0.4,
      },
      { route_type: "wire", x: 8, y: 0, width: 0.2, layer: "top" },
    ],
  }

  const graphics = createPostProcessingVisualization({
    traces: [trace],
    obstacles: [],
    bounds: { minX: -1, maxX: 9, minY: -1, maxY: 1 },
    layerCount: 2,
    activeConnectionNames: null,
    previewPath: null,
  })

  expect(graphics.lines).toHaveLength(2)
  expect(graphics.lines![0]!.layer).toBe("z1")
  expect(graphics.lines![0]!.points).toEqual([
    { x: 0, y: 0 },
    { x: 4, y: 0 },
  ])
  expect(graphics.lines![1]!.layer).toBe("z0")
  expect(graphics.lines![1]!.points).toMatchObject([
    { x: 4, y: 0 },
    { x: 8, y: 0 },
  ])
})
