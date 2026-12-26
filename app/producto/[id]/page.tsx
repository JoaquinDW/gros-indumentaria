"use client"

import { use, useState, useEffect } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { ChevronLeft, ShoppingCart, MessageCircle } from "lucide-react"
import { useCart } from "@/hooks/use-cart"
import { useRouter } from "next/navigation"
import { AlertModal } from "@/components/ui/alert-modal"
import { DiscountBadge, PriceTag } from "@/components/price-tag"
import { formatDiscountEnd, productUnitPrice } from "@/lib/pricing"
import { groupPersonalizations, type Personalization } from "@/lib/personalization"
import { WHATSAPP_NUMBER } from "@/lib/contact"

export default function ProductDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const productId = Number.parseInt(id)
  const router = useRouter()

  const [product, setProduct] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)

  const [selectedImage, setSelectedImage] = useState(0)
  const [selectedSize, setSelectedSize] = useState("")
  const [selectedFabric, setSelectedFabric] = useState("")
  const [quantity, setQuantity] = useState(1)
  // One name/number per unit; kept beyond the quantity so lowering and then
  // raising it again does not lose what was typed
  const [personalizations, setPersonalizations] = useState<Personalization[]>([])
  const { addItem } = useCart()
  const [alertModal, setAlertModal] = useState<{
    isOpen: boolean
    message: string
    type: "success" | "error" | "info"
    actionButton?: {
      label: string
      onClick: () => void
    }
  }>({
    isOpen: false,
    message: "",
    type: "info",
  })

  useEffect(() => {
    loadProduct()
  }, [productId])

  const loadProduct = async () => {
    try {
      const response = await fetch("/api/products")
      const data = await response.json()

      if (data.products) {
        const foundProduct = data.products.find((p: any) => p.id === productId)

        if (foundProduct) {
          // Transform product data - fabrics is now an object with prices
          const transformedProduct = {
            ...foundProduct,
            images: foundProduct.images && foundProduct.images.length > 0
              ? foundProduct.images
              : (foundProduct.image_url ? [foundProduct.image_url] : ["/placeholder.svg"]),
            image_positions: foundProduct.image_positions || [],
            sizes: foundProduct.sizes || ["S", "M", "L", "XL"],
            fabrics: foundProduct.fabrics || {},
            leadTime: foundProduct.lead_time || "7-10 días",
            description_long: foundProduct.description || "Producto de alta calidad personalizable."
          }

          setProduct(transformedProduct)

          // Preselect the first fabric; the price follows the selected fabric
          const fabricNames = Object.keys(transformedProduct.fabrics)
          if (fabricNames.length > 0) {
            setSelectedFabric(fabricNames[0])
          }
        } else {
          setNotFound(true)
        }
      }
    } catch (error) {
      console.error("Error loading product:", error)
      setNotFound(true)
    } finally {
      setLoading(false)
    }
  }

  const updatePersonalization = (index: number, change: Personalization) => {
    setPersonalizations((prev) => {
      const next = [...prev]
      next[index] = { ...next[index], ...change }
      return next
    })
  }

  const handleFabricChange = (fabricName: string) => {
    setSelectedFabric(fabricName)
  }

  // Unit price for the selected fabric, with the product's discount if active
  const unitPrice = product ? productUnitPrice(product, selectedFabric || undefined) : null

  const handleAddToCart = () => {
    if (!selectedSize) {
      setAlertModal({
        isOpen: true,
        message: "Por favor selecciona un talle",
        type: "error",
      })
      return
    }
    if (Object.keys(product.fabrics).length > 0 && !selectedFabric) {
      setAlertModal({
        isOpen: true,
        message: "Por favor selecciona un tipo de tela",
        type: "error",
      })
      return
    }
    if (!unitPrice) {
      setAlertModal({
        isOpen: true,
        message: "Este producto no tiene un precio disponible. Consultanos por WhatsApp.",
        type: "error",
      })
      return
    }
    // Each distinct name/number becomes its own cart line; identical or
    // blank ones are grouped with their quantity
    const lines = groupPersonalizations(
      Array.from({ length: quantity }, (_, i) => personalizations[i] ?? {}),
      { name: !!product.name_field_enabled, number: !!product.number_field_enabled }
    )
    for (const line of lines) {
      addItem({
        productId: product.id,
        name: product.name,
        price: unitPrice.price,
        originalPrice: unitPrice.originalPrice,
        quantity: line.quantity,
        size: selectedSize,
        color: "Sin color",
        fabric: selectedFabric || "Sin especificar",
        personalizationName: line.personalizationName,
        personalizationNumber: line.personalizationNumber,
        image: product.images[0],
      })
    }

    setAlertModal({
      isOpen: true,
      message: "Producto agregado al carrito exitosamente",
      type: "success",
      actionButton: {
        label: "Ir al Carrito",
        onClick: () => router.push("/carrito"),
      },
    })
  }

  // Loading state
  if (loading) {
    return (
      <div style={{ backgroundColor: "var(--gros-white)" }} className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <p className="text-lg" style={{ color: "#666666" }}>Cargando producto...</p>
        </div>
      </div>
    )
  }

  // Not found state
  if (notFound || !product) {
    return (
      <div style={{ backgroundColor: "var(--gros-white)" }} className="min-h-screen">
        <header className="border-b py-4 px-4 md:px-8" style={{ backgroundColor: "var(--gros-white)" }}>
          <div className="max-w-7xl mx-auto flex items-center justify-between">
            <Link
              href="/clubes"
              className="flex items-center gap-2 hover:opacity-75"
              style={{ color: "var(--gros-red)" }}
            >
              <ChevronLeft className="h-5 w-5" />
              Volver al catálogo
            </Link>
          </div>
        </header>
        <div className="flex items-center justify-center py-20">
          <div className="text-center">
            <h1 className="text-3xl font-bold mb-4" style={{ color: "var(--gros-black)" }}>
              Producto no encontrado
            </h1>
            <p className="text-lg mb-6" style={{ color: "#666666" }}>
              El producto que buscas no existe o no está disponible.
            </p>
            <Link href="/clubes">
              <Button
                style={{ backgroundColor: "var(--gros-red)", color: "var(--gros-white)" }}
                className="hover:opacity-90"
              >
                Ver todos los productos
              </Button>
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div style={{ backgroundColor: "var(--gros-white)" }} className="min-h-screen">
      {/* Header */}
      <header className="border-b sticky top-0 z-40 py-4 px-4 md:px-8" style={{ backgroundColor: "var(--gros-white)" }}>
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <Link
            href="/clubes"
            className="flex items-center gap-2 hover:opacity-75"
            style={{ color: "var(--gros-red)" }}
          >
            <ChevronLeft className="h-5 w-5" />
            Volver al catálogo
          </Link>
        </div>
      </header>

      {/* Product Detail */}
      <section className="py-12 px-4 md:px-8">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Image Gallery */}
          <div className="space-y-4">
            <div
              className="relative rounded-lg overflow-hidden aspect-[3/4]"
              style={{ backgroundColor: "var(--gros-sand)" }}
            >
              {unitPrice?.discountPercent && <DiscountBadge percent={unitPrice.discountPercent} className="text-base" />}
              <img
                src={product.images[selectedImage] || "/placeholder.svg?height=500&width=500&query=product"}
                alt={product.name}
                className="w-full h-full object-contain"
                style={
                  product.image_positions?.[selectedImage]
                    ? {
                        objectPosition: `${product.image_positions[selectedImage].x}% ${product.image_positions[selectedImage].y}%`,
                        transform: `scale(${product.image_positions[selectedImage].scale})`,
                      }
                    : {}
                }
              />
            </div>
            <div className="flex gap-2 overflow-x-auto">
              {product.images.map((image: string, idx: number) => (
                <button
                  key={idx}
                  onClick={() => setSelectedImage(idx)}
                  className="h-20 w-20 flex-shrink-0 rounded-lg overflow-hidden border-2 transition"
                  style={{
                    borderColor: selectedImage === idx ? "var(--gros-red)" : "#e0e0e0",
                    backgroundColor: "var(--gros-sand)"
                  }}
                >
                  <img
                    src={image || "/placeholder.svg?height=80&width=80&query=product"}
                    alt={`${product.name} ${idx}`}
                    className="w-full h-full object-contain"
                    style={
                      product.image_positions?.[idx]
                        ? {
                            objectPosition: `${product.image_positions[idx].x}% ${product.image_positions[idx].y}%`,
                            transform: `scale(${product.image_positions[idx].scale})`,
                          }
                        : {}
                    }
                  />
                </button>
              ))}
            </div>
          </div>

          {/* Product Info */}
          <div>
            <div className="mb-6">
              <Badge variant="secondary" className="mb-3">
                {product.category}
              </Badge>
              <h1 className="text-4xl font-bold font-serif mb-2" style={{ color: "var(--gros-black)" }}>
                {product.name}
              </h1>
              <p className="text-xl mb-4" style={{ color: "#666666" }}>
                {product.description}
              </p>
              <div className="flex items-baseline gap-2">
                {product.price_on_request ? (
                  <span className="text-3xl font-bold" style={{ color: "var(--gros-red)" }}>
                    Solicitar cotización
                  </span>
                ) : unitPrice ? (
                  <>
                    <PriceTag
                      price={unitPrice.price}
                      originalPrice={unitPrice.originalPrice}
                      priceClassName="text-4xl"
                      originalClassName="text-2xl"
                    />
                    <span className="text-sm" style={{ color: "#999999" }}>
                      por unidad
                    </span>
                  </>
                ) : null}
              </div>
              {unitPrice?.discountPercent && (
                <p className="text-sm font-bold mt-2" style={{ color: "var(--gros-red)" }}>
                  {Math.round(unitPrice.discountPercent)}% OFF
                  {product.discount_ends_at && ` · Promoción válida hasta el ${formatDiscountEnd(product.discount_ends_at)}`}
                </p>
              )}
              <p className="text-sm mt-2" style={{ color: "#999999" }}>
                Producción: {product.leadTime}
              </p>
            </div>

            <Card className="p-6 space-y-6" style={{ backgroundColor: "var(--gros-white)" }}>
              {/* Sizes */}
              <div>
                <label className="block text-sm font-bold mb-3" style={{ color: "var(--gros-black)" }}>
                  Talle
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {product.sizes.map((size: string) => (
                    <button
                      key={size}
                      onClick={() => setSelectedSize(size)}
                      className="py-2 px-3 text-center border-2 rounded font-semibold transition"
                      style={{
                        borderColor: selectedSize === size ? "var(--gros-red)" : "#d0d0d0",
                        backgroundColor: selectedSize === size ? "var(--gros-red)" : "var(--gros-white)",
                        color: selectedSize === size ? "var(--gros-white)" : "var(--gros-black)",
                      }}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>

              {/* Fabrics */}
              {Object.keys(product.fabrics).length > 0 && (
                <div>
                  <label className="block text-sm font-bold mb-3" style={{ color: "var(--gros-black)" }}>
                    Tipo de Tela
                  </label>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {Object.entries(product.fabrics).map(([fabricName]: [string, any]) => {
                      const fabricPrice = productUnitPrice(product, fabricName)
                      return (
                      <button
                        key={fabricName}
                        onClick={() => handleFabricChange(fabricName)}
                        className="py-3 px-4 text-left border-2 rounded font-semibold transition"
                        style={{
                          borderColor: selectedFabric === fabricName ? "var(--gros-red)" : "#d0d0d0",
                          backgroundColor: selectedFabric === fabricName ? "var(--gros-red)" : "var(--gros-white)",
                          color: selectedFabric === fabricName ? "var(--gros-white)" : "var(--gros-black)",
                        }}
                      >
                        <div className="flex justify-between items-center">
                          <span>{fabricName}</span>
                          {!product.price_on_request && fabricPrice && (
                            <span className="text-sm font-bold">
                              {fabricPrice.originalPrice !== undefined && (
                                <s className="mr-2 font-normal opacity-60">${fabricPrice.originalPrice}</s>
                              )}
                              ${fabricPrice.price}
                            </span>
                          )}
                        </div>
                      </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Quantity */}
              <div>
                <label className="block text-sm font-bold mb-3" style={{ color: "var(--gros-black)" }}>
                  Cantidad
                </label>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    className="h-10 w-10 border rounded hover:bg-gray-100"
                    style={{ borderColor: "#d0d0d0" }}
                  >
                    −
                  </button>
                  <input
                    type="number"
                    value={quantity}
                    onChange={(e) => setQuantity(Math.max(1, Number.parseInt(e.target.value) || 1))}
                    className="h-10 w-16 text-center border rounded"
                    style={{ borderColor: "#d0d0d0" }}
                  />
                  <button
                    onClick={() => setQuantity(quantity + 1)}
                    className="h-10 w-10 border rounded hover:bg-gray-100"
                    style={{ borderColor: "#d0d0d0" }}
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Personalization: one name and number per unit */}
              {(product.name_field_enabled || product.number_field_enabled) && (
                <div>
                  <label className="block text-sm font-bold mb-1" style={{ color: "var(--gros-black)" }}>
                    Personalización <span style={{ color: "#999999", fontWeight: "normal" }}>(opcional)</span>
                  </label>
                  <p className="text-xs mb-3" style={{ color: "#999999" }}>
                    {quantity > 1
                      ? `Completá los datos de cada una de las ${quantity} prendas. Las que dejes vacías van sin personalizar.`
                      : "Escribilo tal como querés que aparezca en la prenda."}
                  </p>
                  <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                    {Array.from({ length: quantity }, (_, i) => (
                      <div key={i} className="flex items-center gap-2">
                        {quantity > 1 && (
                          <span className="w-16 shrink-0 text-xs font-bold" style={{ color: "var(--gros-black)" }}>
                            Prenda {i + 1}
                          </span>
                        )}
                        {product.name_field_enabled && (
                          <input
                            type="text"
                            aria-label={quantity > 1 ? `Nombre de la prenda ${i + 1}` : "Nombre"}
                            placeholder="Nombre"
                            value={personalizations[i]?.name ?? ""}
                            onChange={(e) => updatePersonalization(i, { name: e.target.value })}
                            className="flex-1 min-w-0 px-3 py-2 border rounded"
                            style={{ borderColor: "#d0d0d0" }}
                          />
                        )}
                        {product.number_field_enabled && (
                          <input
                            type="text"
                            aria-label={quantity > 1 ? `Número de la prenda ${i + 1}` : "Número"}
                            placeholder="Número (ej: 10)"
                            value={personalizations[i]?.number ?? ""}
                            onChange={(e) => updatePersonalization(i, { number: e.target.value })}
                            className={`${product.name_field_enabled ? "w-36" : "flex-1"} min-w-0 px-3 py-2 border rounded`}
                            style={{ borderColor: "#d0d0d0" }}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="space-y-3 pt-4">
                {!product.price_on_request && (
                  <Button
                    onClick={handleAddToCart}
                    className="w-full font-bold h-12 hover:opacity-90"
                    style={{ backgroundColor: "var(--gros-red)", color: "var(--gros-white)" }}
                  >
                    <ShoppingCart className="mr-2 h-5 w-5" />
                    Agregar al Carrito
                  </Button>
                )}
                <a href={`https://wa.me/${WHATSAPP_NUMBER}?text=Me%20interesa%20este%20producto`} className="block">
                  <Button
                    className="w-full font-bold h-12"
                    style={{
                      backgroundColor: "var(--gros-white)",
                      color: "var(--gros-red)",
                      border: "2px solid var(--gros-red)",
                    }}
                  >
                    <MessageCircle className="mr-2 h-5 w-5" />
                    {product.price_on_request ? "Solicitar cotización por WhatsApp" : "Consultar por WhatsApp"}
                  </Button>
                </a>
              </div>
            </Card>

            {/* Description */}
            <div className="mt-8 p-6 rounded-lg" style={{ backgroundColor: "var(--gros-sand)" }}>
              <h3 className="text-lg font-bold mb-4" style={{ color: "var(--gros-black)" }}>
                Detalles del Producto
              </h3>
              <p className="whitespace-pre-line text-sm" style={{ color: "#555555" }}>
                {product.description_long}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="text-white py-8 px-4 md:px-8 mt-12" style={{ backgroundColor: "var(--gros-black)" }}>
        <div className="max-w-7xl mx-auto text-center">
          <p className="mb-2">Gros Indumentaria © 2025</p>
          <p style={{ color: "#999999" }}>Prendas Personalizadas de Calidad</p>
        </div>
      </footer>

      {/* Alert Modal */}
      <AlertModal
        isOpen={alertModal.isOpen}
        onClose={() => setAlertModal({ ...alertModal, isOpen: false })}
        message={alertModal.message}
        type={alertModal.type}
        actionButton={alertModal.actionButton}
      />
    </div>
  )
}
