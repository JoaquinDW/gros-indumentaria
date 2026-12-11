import { describe, expect, it, vi } from "vitest"
import { notifyRelatedClubs, orderProductIds } from "@/lib/email"

describe("orderProductIds", () => {
  it("reads the productId the cart stores", () => {
    expect(orderProductIds([{ productId: 31, name: "Camiseta" }, { productId: 12 }])).toEqual([31, 12])
  })

  it("accepts product_id / id and ignores items without a valid id", () => {
    expect(orderProductIds([{ product_id: 5 }, { id: "7" }, { name: "sin id" }, { productId: "abc" }])).toEqual([5, 7])
  })

  it("removes duplicates and handles empty input", () => {
    expect(orderProductIds([{ productId: 3 }, { productId: 3 }])).toEqual([3])
    expect(orderProductIds(null)).toEqual([])
  })
})

describe("notifyRelatedClubs", () => {
  it("looks up the clubs of the products in the order", async () => {
    const inCalls: Record<string, unknown[]> = {}
    const supabase = {
      from: vi.fn((table: string) => ({
        select: vi.fn(() => {
          if (table === "club_products") {
            return {
              in: vi.fn(async (column: string, values: unknown[]) => {
                inCalls[`club_products.${column}`] = values
                return { data: [{ club_id: 36 }], error: null }
              }),
            }
          }
          return {
            in: vi.fn((column: string, values: unknown[]) => {
              inCalls[`clubs.${column}`] = values
              // No club has an email in this test: nothing is sent
              return { not: vi.fn(async () => ({ data: [], error: null })) }
            }),
          }
        }),
      })),
    }

    await notifyRelatedClubs(
      { club_id: 1, items: [{ productId: 31 }] } as any,
      "status_change",
      supabase,
      "shipped",
    )

    expect(inCalls["club_products.product_id"]).toEqual([31])
    expect(inCalls["clubs.id"]).toEqual([1, 36])
  })
})
