import { expect, test } from "bun:test"
import { PostProcessingSolver } from "../../lib"
import { createPostProcessingTestParams } from "./createPostProcessingTestParams"

test("couples only the trunks when each lane shares a port with a tie", () => {
  const { simpleRouteJson: _fixture, ...params } =
    createPostProcessingTestParams()
  const pair = params.differentialPairs[0]!
  pair.minimumCenterlineDistance = pair.maximumCenterlineDistance = 0.4
  for (const lane of params.hdRoutes.slice()) {
    const port = lane.connectionName + "_port"
    lane.endPcbPortId = port
    const end = lane.route.at(-1)!
    params.hdRoutes.push({
      connectionName: lane.connectionName + "_tie",
      startPcbPortId: port,
      traceThickness: lane.traceThickness,
      viaDiameter: lane.viaDiameter,
      route: [end, { ...end, x: end.x + 1 }],
      vias: [],
    })
  }
  // Coincident copper alone must never grant the clearance exception.
  const unrelated = structuredClone(params)
  unrelated.hdRoutes[2]!.startPcbPortId = "different_port"
  const blocked = new PostProcessingSolver(unrelated)
  blocked.solve()
  expect(blocked.getOutput().postProcessingErrors.length).toBeGreaterThan(0)

  const solver = new PostProcessingSolver(params)
  solver.solve()
  const { hdRoutes, postProcessingErrors } = solver.getOutput()
  expect(postProcessingErrors).toEqual([])
  expect(hdRoutes.slice(2)).toEqual(params.hdRoutes.slice(2))
  const [positive, negative] = hdRoutes
  expect(positive!.route.length).toBeGreaterThan(2)
  expect(positive!.route[1]!.y - negative!.route[1]!.y).toBeCloseTo(0.4)
})
