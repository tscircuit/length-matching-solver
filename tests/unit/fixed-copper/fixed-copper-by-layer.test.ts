import { expect, test } from "bun:test"
import { createFixedCopperByLayer } from "../../../lib/length-matching/validation/createFixedCopperByLayer"
import type { SimplifiedPcbTraces } from "../../../lib/types"

test("indexes immutable trace segments and layer-spanning vias once by z layer", () => {
  const traces: SimplifiedPcbTraces = [
    {
      type: "pcb_trace",
      pcb_trace_id: "fixed_bus_trace",
      connection_name: "source_net_fixed",
      route: [
        { route_type: "wire", x: 0, y: 0, width: 0.16, layer: "top" },
        { route_type: "wire", x: 4, y: 0, width: 0.16, layer: "top" },
        {
          route_type: "via",
          x: 4,
          y: 0,
          from_layer: "top",
          to_layer: "inner1",
          via_diameter: 0.5,
        },
        { route_type: "wire", x: 4, y: 3, width: 0.16, layer: "inner1" },
      ],
    },
  ]

  const byLayer = createFixedCopperByLayer(traces, 4)

  expect(byLayer).toHaveLength(4)
  expect(byLayer[0]?.segments).toHaveLength(1)
  expect(byLayer[0]?.vias).toHaveLength(1)
  expect(byLayer[1]?.segments).toHaveLength(1)
  expect(byLayer[1]?.vias).toHaveLength(1)
  expect(byLayer[2]?.segments).toHaveLength(0)
  expect(byLayer[2]?.vias).toHaveLength(0)
  expect(byLayer[3]?.segments).toHaveLength(0)
  expect(byLayer[3]?.vias).toHaveLength(0)
})
