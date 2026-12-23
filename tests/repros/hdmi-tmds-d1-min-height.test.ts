import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { gunzipSync } from "node:zlib"
import { LengthMatchingSolver } from "../../lib"
import {
  findConnectionRouteIndexes,
  getConnectionLength,
} from "../../lib/length-matching/connection-routes"

test("HDMI TMDS_D1 matches within the declared skew after the minimum-height tooth fix", () => {
  const solverInput: ConstructorParameters<typeof LengthMatchingSolver>[0] =
    JSON.parse(
      gunzipSync(
        readFileSync(
          new URL(
            "../../fixtures/hdmi-tmds-d1-min-height/input.json.gz",
            import.meta.url,
          ),
        ),
      ).toString("utf8"),
    )
  expect(solverInput.layerCount).toBe(4)
  expect(solverInput.obstacleMargin).toBe(0.1)
  expect(solverInput.differentialPairs?.[0]?.connectionNames).toEqual([
    "source_trace_4",
    "source_trace_6",
  ])
  expect(solverInput.differentialPairs?.[0]?.lengthTolerance).toBe(0.5)

  const solver = new LengthMatchingSolver(solverInput)
  const start = performance.now()
  solver.solve()
  console.info(
    `HDMI TMDS_D1 reproduction: ${((performance.now() - start) / 1000).toFixed(3)}s, ${solver.iterations} iterations`,
  )
  expect(solver.failed).toBe(false)
  expect(solver.solved).toBe(true)

  const output = solver.getOutput().matchedHdRoutes
  const shorterBefore = getConnectionLength(
    solverInput.hdRoutes,
    findConnectionRouteIndexes(solverInput.hdRoutes, "source_trace_4"),
  )
  const longerBefore = getConnectionLength(
    solverInput.hdRoutes,
    findConnectionRouteIndexes(solverInput.hdRoutes, "source_trace_6"),
  )
  const shorterAfter = getConnectionLength(
    output,
    findConnectionRouteIndexes(output, "source_trace_4"),
  )
  const longerAfter = getConnectionLength(
    output,
    findConnectionRouteIndexes(output, "source_trace_6"),
  )
  expect(shorterAfter - shorterBefore).toBeGreaterThan(0)
  expect(longerAfter).toBe(longerBefore)
  expect(Math.abs(longerAfter - shorterAfter)).toBeLessThanOrEqual(0.5)
  expect(solver.visualize()).toMatchGraphicsSvg(import.meta.path)
})
