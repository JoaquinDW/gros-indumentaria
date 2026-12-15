import { describe, expect, it } from "vitest"
import {
  CART_CHANGED_ERROR,
  activeDiscountPercent,
  discountEndDateInput,
  normalizeDiscountInput,
  priceCheckoutItems,
  productUnitPrice,
  repriceCartLines,
} from "@/lib/pricing"

const now = new Date("2026-12-15T15:00:00Z")

describe("activeDiscountPercent", () => {
  it("is 0 without a discount", () => {
    expect(activeDiscountPercent({ discount_percent: null }, now)).toBe(0)
  })

  it("applies until the end date and stops after it", () => {
    const product = { discount_percent: 20, discount_ends_at: "2026-12-16T02:59:59Z" }
    expect(activeDiscountPercent(product, now)).toBe(20)
    expect(activeDiscountPercent(product, new Date("2026-12-16T03:00:00Z"))).toBe(0)
  })

  it("accepts the numeric string Postgres may return", () => {
    expect(activeDiscountPercent({ discount_percent: "15.00" }, now)).toBe(15)
  })
})

describe("productUnitPrice", () => {
  it("uses the base price with the discount", () => {
    expect(productUnitPrice({ price: 10000, discount_percent: 20 }, undefined, now)).toEqual({
      price: 8000,
      originalPrice: 10000,
      discountPercent: 20,
    })
  })

  it("discounts the selected fabric's price", () => {
    const product = { price: 10000, fabrics: { Algodón: 12000, Dry: 15000 }, discount_percent: 10 }
    expect(productUnitPrice(product, "Dry", now)).toEqual({ price: 13500, originalPrice: 15000, discountPercent: 10 })
  })

  it("falls back to the base price for a fabric saved without a price", () => {
    expect(productUnitPrice({ price: 9000, fabrics: { Algodón: 0 } }, "Algodón", now)).toEqual({ price: 9000 })
  })

  it("refuses a fabric the product does not offer and price-on-request products", () => {
    expect(productUnitPrice({ price: 9000, fabrics: { Algodón: 9000 } }, "Lycra", now)).toBeNull()
    expect(productUnitPrice({ price: 9000, price_on_request: true }, undefined, now)).toBeNull()
  })

  it("rounds to whole pesos", () => {
    expect(productUnitPrice({ price: 9999, discount_percent: 15 }, undefined, now)?.price).toBe(8499)
  })
})

describe("normalizeDiscountInput", () => {
  it("removes the discount for an empty or zero percent", () => {
    expect(normalizeDiscountInput("", "2026-12-31")).toEqual({ ok: true, discount_percent: null, discount_ends_at: null })
    expect(normalizeDiscountInput(0, "")).toEqual({ ok: true, discount_percent: null, discount_ends_at: null })
  })

  it("reads a date as the end of that day in Argentina", () => {
    expect(normalizeDiscountInput(20, "2026-12-31")).toEqual({
      ok: true,
      discount_percent: 20,
      discount_ends_at: "2027-01-01T02:59:59.000Z",
    })
    expect(discountEndDateInput("2027-01-01T02:59:59.000Z")).toBe("2026-12-31")
  })

  it("rejects out-of-range percents and bad dates", () => {
    expect(normalizeDiscountInput(95, "").ok).toBe(false)
    expect(normalizeDiscountInput("abc", "").ok).toBe(false)
    expect(normalizeDiscountInput(10, "not a date").ok).toBe(false)
  })
})

describe("priceCheckoutItems", () => {
  const products = [
    { id: 1, price: 10000, discount_percent: 20, active: true },
    { id: 2, price: 5000, fabrics: { Dry: 6000 }, active: true },
    { id: 3, price: 5000, active: false },
  ]

  it("ignores the price the browser sent", () => {
    const result = priceCheckoutItems(
      [
        { productId: 1, quantity: 2, price: 1, fabric: "Sin especificar" },
        { productId: 2, quantity: 1, price: 1, originalPrice: 99, fabric: "Dry" },
      ],
      products,
      now
    )
    expect(result).toEqual({
      ok: true,
      items: [
        { productId: 1, quantity: 2, price: 8000, originalPrice: 10000, fabric: "Sin especificar" },
        { productId: 2, quantity: 1, price: 6000, fabric: "Dry" },
      ],
    })
  })

  it("rejects inactive or missing products and bad quantities", () => {
    expect(priceCheckoutItems([{ productId: 3, quantity: 1 }], products, now)).toEqual({ ok: false, error: CART_CHANGED_ERROR })
    expect(priceCheckoutItems([{ productId: 9, quantity: 1 }], products, now)).toEqual({ ok: false, error: CART_CHANGED_ERROR })
    expect(priceCheckoutItems([{ productId: 1, quantity: 0 }], products, now).ok).toBe(false)
    expect(priceCheckoutItems([{ productId: 1, quantity: 1.5 }], products, now).ok).toBe(false)
  })
})

describe("repriceCartLines", () => {
  it("applies a discount that started after the item was added, and removes one that ended", () => {
    const lines = [
      { productId: 1, price: 10000, fabric: "Sin especificar" },
      { productId: 2, price: 4000, originalPrice: 5000, fabric: "Sin especificar" },
    ]
    const products = [
      { id: 1, price: 10000, discount_percent: 25 },
      { id: 2, price: 5000, discount_percent: 20, discount_ends_at: "2026-12-01T00:00:00Z" },
    ]
    expect(repriceCartLines(lines, products, now)).toEqual([
      { productId: 1, price: 7500, originalPrice: 10000, fabric: "Sin especificar" },
      { productId: 2, price: 5000, fabric: "Sin especificar" },
    ])
  })

  it("keeps the same objects when nothing changed", () => {
    const lines = [{ productId: 1, price: 10000 }]
    expect(repriceCartLines(lines, [{ id: 1, price: 10000 }], now)[0]).toBe(lines[0])
  })
})
