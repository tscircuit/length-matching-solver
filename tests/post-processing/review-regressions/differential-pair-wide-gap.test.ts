import { expect, test } from "bun:test"
import {
  PostProcessingSolver,
  type PostProcessingSolverParams,
} from "../../../lib"

test("routes a USB pair between two SOIC-8 chips", async () => {
  // Pipeline9's post-processing input for two chips and one <differentialpair>.
  const fixtureUrl = new URL(
    "../../../fixtures/differential-pair-wide-gap/differential-pair-wide-gap.json",
    import.meta.url,
  )
  const params: PostProcessingSolverParams = await Bun.file(fixtureUrl).json()
  const solver = new PostProcessingSolver(params)
  solver.solve()

  expect(solver.getOutput().postProcessingErrors).toEqual([])
  await expect({
    ...solver.finalVisualize()!,
    texts: [
      { x: -9, y: 0, text: "U1", fontSize: 1 },
      { x: 9, y: 0, text: "U2", fontSize: 1 },
      {
        x: 0,
        y: 7,
        text: "2 wires from U1 to U2",
        fontSize: 1,
        color: "#166534",
      },
    ],
  }).toMatchGraphicsSvg(import.meta.path, { backgroundColor: "white" })
})
