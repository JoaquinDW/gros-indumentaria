import { cn } from "@/lib/utils"

interface PriceTagProps {
  price: number
  /** The price before the discount; when given it is shown struck through. */
  originalPrice?: number
  className?: string
  /** Classes for the current price (size, weight). */
  priceClassName?: string
  /** Classes for the struck-through price. */
  originalClassName?: string
}

/** A price, with the original price struck through beside it when discounted. */
export function PriceTag({ price, originalPrice, className, priceClassName, originalClassName }: PriceTagProps) {
  const discounted = originalPrice !== undefined && originalPrice > price
  return (
    <span className={cn("inline-flex flex-wrap items-baseline gap-x-2", className)}>
      {discounted && (
        <s className={cn("text-sm font-normal", originalClassName)} style={{ color: "#999999" }}>
          <span className="sr-only">Antes </span>${originalPrice}
        </s>
      )}
      <span className={cn("font-bold", priceClassName)} style={{ color: "var(--gros-red)" }}>
        {discounted && <span className="sr-only">Ahora </span>}${price}
      </span>
    </span>
  )
}

/** "-20%" badge for product images. */
export function DiscountBadge({ percent, className }: { percent: number; className?: string }) {
  return (
    <span
      className={cn("absolute top-3 left-3 z-10 rounded px-2 py-1 text-sm font-bold text-white shadow", className)}
      style={{ backgroundColor: "var(--gros-black)" }}
    >
      -{Math.round(percent)}% OFF
    </span>
  )
}
