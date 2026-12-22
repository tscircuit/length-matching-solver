import { DifferentialPairRoutingSession } from "../../lib/post-processing/routing/DifferentialPairRoutingSession"
import { expect, test } from "bun:test"
import { createPostProcessingModel } from "../../lib/post-processing/binding/createPostProcessingModel"
import { createSearchGeometryValidator } from "../../lib/post-processing/geometry/createSearchGeometryValidator"
import { getTerminalTies } from "../../lib/post-processing/geometry/getTerminalTies"
import { validateCandidateGeometry } from "../../lib/post-processing/geometry/validateCandidateGeometry"
import { parseSimplifiedPcbTrace } from "../../lib/post-processing/model/parseSimplifiedPcbTrace"
import { createPostProcessingTestParams } from "./createPostProcessingTestParams"

const port = { x: 0, y: 2, z: 0 }
const up = { ...port, y: 3 }
const across = { ...up, x: 5 }

for (const [name, route, valid] of [
  ["diverging lead", [port, up], true],
  ["opposite lead", [port, { ...port, x: -1 }], true],
  ["displaced port", [{ ...port, x: 1 }, up], false],
  ["remote crossing", [port, up, across, { ...across, y: 1 }], false],
  ["remote clearance", [port, up, across, { ...across, y: 2.3 }], false],
  ["return to port", [port, up, { ...up, x: -1 }, port], false],
  ["near retrace", [port, { ...port, x: 5, y: 2.01 }], false],
  ["collinear retrace", [port, { ...port, x: 5 }], false],
] as const) {
  test(`terminal tie search and validation agree on ${name}`, () => {
    const params = createPostProcessingTestParams()
    const lane = params.hdRoutes[0]!
    lane.startPcbPortId = "shared"
    params.hdRoutes.push({ ...lane, connectionName: "tie", route: [...route] })
    const { traces, bounds, layerCount, obstacles } =
      createPostProcessingModel(params).params.simpleRouteJson
    const first = parseSimplifiedPcbTrace(traces[0]!, layerCount)
    const second = parseSimplifiedPcbTrace(traces[1]!, layerCount)
    const context = {
      immutableTraces: traces.slice(2),
      bounds,
      layerCount,
      obstacles,
    }
    const start = { x: 0, y: 0, layer: "top" }
    const end = { ...start, x: 10 }
    const search = createSearchGeometryValidator({
      ...context,
      terminalTies: getTerminalTies([first, second], context.immutableTraces),
      start,
      end,
      side: 1,
      centerlineSpacing: 4,
      firstConnectionName: first.source.connection_name,
      secondConnectionName: second.source.connection_name,
      firstStartTerminal: first.points[0]!,
      secondStartTerminal: second.points[0]!,
      firstEndTerminal: first.points.at(-1)!,
      secondEndTerminal: second.points.at(-1)!,
      firstWidth: first.width,
      secondWidth: second.width,
      firstViaDiameter: first.viaDiameter,
      secondViaDiameter: second.viaDiameter,
    })
    expect(search.isTerminalFanoutValid(end, { x: 1, y: 0 }, "start")).toBe(
      valid,
    )
    expect(validateCandidateGeometry(first, second, context)).toBe(valid)
  })
}

for (const atStart of [true, false]) {
  test(`escapes an inward tie at the ${atStart ? "start" : "end"} and validates the emitted copper`, () => {
    const params = createPostProcessingTestParams()
    const lane = params.hdRoutes[0]!
    lane[atStart ? "startPcbPortId" : "endPcbPortId"] = "shared"
    const x = atStart ? 0 : 10
    const turn = { x: atStart ? 0.8 : 9.2, y: 2, z: 0 }
    const route = [{ ...port, x }, turn, { ...turn, y: 1 }]
    params.hdRoutes.push({
      ...lane,
      connectionName: "tie",
      route: atStart ? route : route.reverse(),
    })
    const model = createPostProcessingModel(params).params.simpleRouteJson
    const session = new DifferentialPairRoutingSession({
      ...model,
      pair: model.differentialPairs[0]!,
    })
    while (!session.isComplete()) session.step()
    const result = session.getResult()
    if (result.status !== "accepted") throw new Error("expected replacement")
    const { firstParsed, secondParsed } = result.candidate
    expect(firstParsed.points.at(atStart ? 1 : -2)!.y).toBeGreaterThan(2)
    expect(
      validateCandidateGeometry(firstParsed, secondParsed, {
        ...model,
        immutableTraces: model.traces.slice(2),
      }),
    ).toBe(true)
  })
}
