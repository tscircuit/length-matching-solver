import { expect, test } from "bun:test"
import {
  PostProcessingSolver,
  type PostProcessingSolverParams,
} from "../../../lib"

test("routes a USB pair between two SOIC-8 chips", async () => {
  // Pipeline9's post-processing input for two chips and one <differentialpair>.
  const fixtureUrl = new URL("../fixtures/soic8-usb-pair.json", import.meta.url)
  const params: PostProcessingSolverParams = await Bun.file(fixtureUrl).json()
  const solver = new PostProcessingSolver(params)

  // BUG: this pair is valid, but the 45-degree step rejects its 1.25 mm gap.
  expect(() => solver.solve()).toThrow("produced invalid complete copper")

  await expect({
    ...solver.differentialPairReroutingSolver!.visualize(),
    texts: [
      { x: -9, y: 0, text: "U1", fontSize: 1 },
      { x: 9, y: 0, text: "U2", fontSize: 1 },
      { x: -2, y: 3.27, text: "1.25 mm gap", fontSize: 0.7 },
      {
        x: 0,
        y: 7,
        text: "BUG: this pair is rejected, no wires returned",
        fontSize: 1,
        color: "#b91c1c",
      },
    ],
  }).toMatchGraphicsSvg(import.meta.path, { backgroundColor: "white" })
})
