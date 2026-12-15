// Product pricing: base/fabric prices plus an optional, time-limited
// percentage discount. Shared by the storefront, the cart and the server so
// every place computes the same final price.

export interface PricedProduct {
  id?: number
  price?: number | string | null
  price_on_request?: boolean | null
  fabrics?: Record<string, number | string> | null
  discount_percent?: number | string | null
  discount_ends_at?: string | null
  active?: boolean | null
}

export interface UnitPrice {
  /** What the customer pays per unit. */
  price: number
  /** The price before the discount, only present when a discount applies. */
  originalPrice?: number
  discountPercent?: number
}

// Argentina has no daylight saving time, so its offset is always -03:00.
const AR_OFFSET = "-03:00"
const AR_TIME_ZONE = "America/Argentina/Buenos_Aires"

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null
  const n = typeof value === "number" ? value : Number(value)
  return Number.isFinite(n) ? n : null
}

/** The discount percent in force right now, or 0 when there is none. */
export function activeDiscountPercent(product: PricedProduct, now: Date = new Date()): number {
  const percent = toNumber(product.discount_percent)
  if (percent === null || percent <= 0 || percent >= 100) return 0
  if (product.discount_ends_at) {
    const endsAt = new Date(product.discount_ends_at)
    if (!Number.isNaN(endsAt.getTime()) && endsAt.getTime() < now.getTime()) return 0
  }
  return percent
}

/** Applies a percentage discount, rounded to whole pesos. */
export function applyDiscount(price: number, percent: number): number {
  if (percent <= 0) return price
  return Math.round(price * (1 - percent / 100))
}

/** Prices one listed amount (base price or a fabric price) with the active discount. */
export function priceWithDiscount(
  product: PricedProduct,
  amount: number | string | null | undefined,
  now: Date = new Date()
): UnitPrice | null {
  const base = toNumber(amount)
  if (base === null || base <= 0) return null
  const percent = activeDiscountPercent(product, now)
  if (percent === 0) return { price: base }
  return { price: applyDiscount(base, percent), originalPrice: base, discountPercent: percent }
}

/**
 * The unit price of a product for the chosen fabric. Returns null when the
 * product cannot be bought at a price: it is "price on request", or the fabric
 * is not one the product offers.
 */
export function productUnitPrice(
  product: PricedProduct,
  fabric?: string | null,
  now: Date = new Date()
): UnitPrice | null {
  if (product.price_on_request) return null

  const fabrics = product.fabrics && typeof product.fabrics === "object" ? product.fabrics : {}
  const fabricNames = Object.keys(fabrics)

  if (fabricNames.length > 0) {
    if (!fabric || !(fabric in fabrics)) return null
    const fabricPrice = toNumber(fabrics[fabric])
    // A fabric saved without its own price falls back to the base price.
    if (fabricPrice !== null && fabricPrice > 0) return priceWithDiscount(product, fabricPrice, now)
  }

  return priceWithDiscount(product, product.price, now)
}

/** "YYYY-MM-DD" (Argentina's calendar) for a stored discount end, for date inputs. */
export function discountEndDateInput(endsAt: string | null | undefined): string {
  if (!endsAt) return ""
  const date = new Date(endsAt)
  if (Number.isNaN(date.getTime())) return ""
  return date.toLocaleDateString("en-CA", { timeZone: AR_TIME_ZONE })
}

/** "dd/mm" (Argentina's calendar) for showing when a discount ends. */
export function formatDiscountEnd(endsAt: string | null | undefined): string {
  if (!endsAt) return ""
  const date = new Date(endsAt)
  if (Number.isNaN(date.getTime())) return ""
  return date.toLocaleDateString("es-AR", { timeZone: AR_TIME_ZONE, day: "2-digit", month: "2-digit" })
}

export type DiscountInput =
  | { ok: true; discount_percent: number | null; discount_ends_at: string | null }
  | { ok: false; error: string }

/**
 * Validates the discount fields an admin sends. An empty or zero percent
 * removes the discount. The end date may be "YYYY-MM-DD", which means the end
 * of that day in Argentina, or a full ISO timestamp.
 */
export function normalizeDiscountInput(percentInput: unknown, endsAtInput: unknown): DiscountInput {
  const percent = toNumber(percentInput)
  if (percentInput !== null && percentInput !== undefined && percentInput !== "" && percent === null) {
    return { ok: false, error: "El porcentaje de descuento no es válido" }
  }
  if (percent === null || percent === 0) {
    return { ok: true, discount_percent: null, discount_ends_at: null }
  }
  if (percent < 1 || percent > 90) {
    return { ok: false, error: "El descuento debe estar entre 1% y 90%" }
  }

  let endsAt: string | null = null
  if (typeof endsAtInput === "string" && endsAtInput.trim()) {
    const raw = endsAtInput.trim()
    const candidate = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T23:59:59${AR_OFFSET}` : raw
    const date = new Date(candidate)
    if (Number.isNaN(date.getTime())) {
      return { ok: false, error: "La fecha de fin del descuento no es válida" }
    }
    endsAt = date.toISOString()
  } else if (endsAtInput !== null && endsAtInput !== undefined && endsAtInput !== "") {
    return { ok: false, error: "La fecha de fin del descuento no es válida" }
  }

  return { ok: true, discount_percent: Math.round(percent * 100) / 100, discount_ends_at: endsAt }
}

export interface CartLine {
  productId: number
  fabric?: string
  price: number
  originalPrice?: number
}

/**
 * Updates cart lines to the current prices of their products, so a discount
 * that started or ended after an item was added shows correctly. Lines whose
 * product or fabric is no longer available are left as they are; the server
 * rejects them at checkout.
 */
export function repriceCartLines<T extends CartLine>(lines: T[], products: PricedProduct[], now: Date = new Date()): T[] {
  const byId = new Map(products.filter((p) => p.id !== undefined).map((p) => [Number(p.id), p]))
  return lines.map((line) => {
    const product = byId.get(Number(line.productId))
    if (!product) return line
    const fabric = line.fabric && line.fabric !== "Sin especificar" ? line.fabric : undefined
    const unit = productUnitPrice(product, fabric, now)
    if (!unit) return line
    if (unit.price === line.price && unit.originalPrice === line.originalPrice) return line
    const { originalPrice: _previous, ...rest } = line
    return (unit.originalPrice !== undefined
      ? { ...rest, price: unit.price, originalPrice: unit.originalPrice }
      : { ...rest, price: unit.price }) as T
  })
}

export const CART_CHANGED_ERROR =
  "Algunos productos de tu carrito cambiaron o ya no están disponibles. Quitalos y volvé a agregarlos."

export type CheckoutPricing<T> = { ok: true; items: T[] } | { ok: false; error: string }

/**
 * Prices checkout items from the products as stored, ignoring any price the
 * browser sent. Fails when an item's product is missing, inactive, priced on
 * request, its fabric is no longer offered, or its quantity is not valid.
 */
export function priceCheckoutItems<T extends { productId: unknown; fabric?: unknown; quantity?: unknown }>(
  items: T[],
  products: PricedProduct[],
  now: Date = new Date()
): CheckoutPricing<T & { price: number; originalPrice?: number }> {
  if (!Array.isArray(items) || items.length === 0) return { ok: false, error: "Tu carrito está vacío" }

  const byId = new Map(products.filter((p) => p.id !== undefined).map((p) => [Number(p.id), p]))
  const priced: Array<T & { price: number; originalPrice?: number }> = []

  for (const item of items) {
    const quantity = Number(item.quantity)
    if (!Number.isInteger(quantity) || quantity < 1) return { ok: false, error: "La cantidad de un producto no es válida" }

    const product = byId.get(Number(item.productId))
    if (!product || product.active === false) return { ok: false, error: CART_CHANGED_ERROR }

    const fabric = typeof item.fabric === "string" && item.fabric !== "Sin especificar" ? item.fabric : undefined
    const unit = productUnitPrice(product, fabric, now)
    if (!unit) return { ok: false, error: CART_CHANGED_ERROR }

    const { originalPrice: _sent, price: _sentPrice, ...rest } = item as T & { price?: unknown; originalPrice?: unknown }
    priced.push({
      ...(rest as T),
      quantity,
      price: unit.price,
      ...(unit.originalPrice !== undefined ? { originalPrice: unit.originalPrice } : {}),
    })
  }

  return { ok: true, items: priced }
}
