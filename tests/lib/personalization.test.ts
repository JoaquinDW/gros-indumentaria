import { describe, expect, it } from "vitest"
import { groupPersonalizations } from "@/lib/personalization"

describe("groupPersonalizations", () => {
  const both = { name: true, number: true }

  it("makes one line per distinct name and number", () => {
    expect(
      groupPersonalizations(
        [{ name: "Juan", number: "10" }, { name: "Pedro", number: "5" }, { name: " Juan ", number: "10" }],
        both
      )
    ).toEqual([
      { personalizationName: "Juan", personalizationNumber: "10", quantity: 2 },
      { personalizationName: "Pedro", personalizationNumber: "5", quantity: 1 },
    ])
  })

  it("groups blank units into one line without personalization", () => {
    expect(groupPersonalizations([{ name: "Ana" }, {}, { name: "  ", number: "" }], both)).toEqual([
      { personalizationName: "Ana", personalizationNumber: undefined, quantity: 1 },
      { personalizationName: undefined, personalizationNumber: undefined, quantity: 2 },
    ])
  })

  it("ignores fields the product does not offer", () => {
    expect(groupPersonalizations([{ name: "Ana", number: "7" }], { name: false, number: true })).toEqual([
      { personalizationName: undefined, personalizationNumber: "7", quantity: 1 },
    ])
  })
})
