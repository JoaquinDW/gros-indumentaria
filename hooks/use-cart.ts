"use client"

import { useState, useCallback, useEffect } from "react"
import { repriceCartLines } from "@/lib/pricing"

export interface CartItem {
  productId: number
  name: string
  price: number
  /** Price before the product's discount, when one applied. */
  originalPrice?: number
  quantity: number
  size: string
  color: string
  fabric: string
  customText?: string
  personalizationName?: string
  personalizationNumber?: string
  image: string
}

export function useCart({ syncPrices = false }: { syncPrices?: boolean } = {}) {
  const [items, setItems] = useState<CartItem[]>([])
  const [isLoading, setIsLoading] = useState(true)

  // Load cart from localStorage on mount
  useEffect(() => {
    const savedCart = localStorage.getItem("gros_cart")
    if (savedCart) {
      try {
        setItems(JSON.parse(savedCart))
      } catch (error) {
        console.error("Error loading cart:", error)
      }
    }
    setIsLoading(false)
  }, [])

  // Bring saved items up to date with current prices and discounts, so a
  // promotion that started or ended since they were added shows correctly.
  useEffect(() => {
    if (!syncPrices || isLoading) return
    let cancelled = false
    fetch("/api/products")
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (cancelled || !Array.isArray(data?.products)) return
        setItems((prev) => {
          const next = repriceCartLines(prev, data.products)
          return next.some((item, i) => item !== prev[i]) ? next : prev
        })
      })
      .catch((error) => console.error("Error updating cart prices:", error))
    return () => {
      cancelled = true
    }
  }, [syncPrices, isLoading])

  // Save cart to localStorage whenever items change
  useEffect(() => {
    if (!isLoading) {
      localStorage.setItem("gros_cart", JSON.stringify(items))
    }
  }, [items, isLoading])

  const addItem = useCallback((item: CartItem) => {
    setItems((prev) => {
      const existingItem = prev.find(
        (i) => i.productId === item.productId &&
               i.size === item.size &&
               i.color === item.color &&
               i.fabric === item.fabric &&
               i.personalizationName === item.personalizationName &&
               i.personalizationNumber === item.personalizationNumber,
      )

      if (existingItem) {
        return prev.map((i) => (i === existingItem ? { ...i, quantity: i.quantity + item.quantity } : i))
      }

      return [...prev, item]
    })
  }, [])

  const updateQuantity = useCallback((productId: number, quantity: number) => {
    setItems((prev) => prev.map((item) => (item.productId === productId ? { ...item, quantity } : item)))
  }, [])

  const removeItem = useCallback((productId: number) => {
    setItems((prev) => prev.filter((item) => item.productId !== productId))
  }, [])

  const clearCart = useCallback(() => {
    setItems([])
  }, [])

  const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0)

  return {
    items,
    total,
    addItem,
    updateQuantity,
    removeItem,
    clearCart,
    isLoading,
  }
}
