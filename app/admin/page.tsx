"use client"

import { useState, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card } from "@/components/ui/card"
import { LogOut, Plus, Package, ShoppingCart, ImageIcon, Folder, Users, GripVertical, FileDown, FileSpreadsheet } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { activeDiscountPercent, applyDiscount, discountEndDateInput, formatDiscountEnd } from "@/lib/pricing"
import { AlertModal } from "@/components/ui/alert-modal"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { ImageUpload } from "@/components/ui/image-upload"
import { MultipleImageUpload } from "@/components/ui/multiple-image-upload"
import { ImagePositionEditor } from "@/components/ui/image-position-editor"
import { Modal } from "@/components/ui/modal"
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core"
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import * as XLSX from "xlsx"
import jsPDF from "jspdf"
import autoTable from "jspdf-autotable"

// Sortable Product Card Component
function SortableProductCard({
  product,
  onEdit,
  onDelete,
  onToggleActive,
}: {
  product: any
  onEdit: (product: any) => void
  onDelete: (id: number) => void
  onToggleActive: (id: number, active: boolean) => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: product.id,
  })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  return (
    <Card ref={setNodeRef} style={style} className="p-6">
      <div className="grid grid-cols-1 md:grid-cols-6 gap-4 items-center">
        <div className="flex items-center gap-3">
          <div
            {...attributes}
            {...listeners}
            className="cursor-grab active:cursor-grabbing touch-none"
            style={{ touchAction: "none" }}
          >
            <GripVertical className="h-5 w-5 text-gray-400" />
          </div>
          <div>
            <p className="text-xs text-gray-500 font-bold">NOMBRE</p>
            <p className="font-bold" style={{ color: "var(--gros-black)" }}>
              {product.name}
            </p>
          </div>
        </div>
        <div>
          <p className="text-xs text-gray-500 font-bold">CATEGORÍA</p>
          <p className="font-bold" style={{ color: "var(--gros-black)" }}>
            {product.category}
          </p>
        </div>
        <div>
          <p className="text-xs text-gray-500 font-bold">PRECIO</p>
          <p className="font-bold text-lg" style={{ color: "var(--gros-red)" }}>
            {product.price_on_request ? "Consultar" : `$${product.price}`}
          </p>
          {!product.price_on_request && product.discount_percent && (
            <p className="text-xs font-bold" style={{ color: activeDiscountPercent(product) ? "#16a34a" : "#9ca3af" }}>
              {activeDiscountPercent(product)
                ? `Oferta -${Number(product.discount_percent)}%${product.discount_ends_at ? ` hasta ${formatDiscountEnd(product.discount_ends_at)}` : ""}`
                : "Oferta vencida"}
            </p>
          )}
        </div>
        <div>
          <p className="text-xs text-gray-500 font-bold">ESTADO</p>
          <p className={`font-bold ${product.active ? "text-green-600" : "text-gray-400"}`}>
            {product.active ? "Activo" : "Inactivo"}
          </p>
        </div>
        <div>
          <Button
            onClick={() => onToggleActive(product.id, product.active)}
            variant="outline"
            className={`w-full ${
              product.active
                ? "border-yellow-500 text-yellow-600 hover:bg-yellow-50"
                : "border-green-500 text-green-600 hover:bg-green-50"
            }`}
          >
            {product.active ? "Desactivar" : "Activar"}
          </Button>
        </div>
        <div className="flex gap-2">
          <Button
            onClick={() => onEdit(product)}
            variant="outline"
            className="border-gros-red text-gros-red hover:bg-gros-red/10 bg-transparent"
            style={{ borderColor: "var(--gros-red)", color: "var(--gros-red)" }}
          >
            Editar
          </Button>
          <Button
            onClick={() => onDelete(product.id)}
            variant="outline"
            className="border-red-500 text-red-500 hover:bg-red-50"
          >
            Eliminar
          </Button>
        </div>
      </div>
    </Card>
  )
}

const ORDER_STATUS_OPTIONS = [
  { value: "pending", label: "Pendiente", tab: "Pendientes" },
  { value: "approved", label: "Aprobado", tab: "Aprobados" },
  { value: "in_production", label: "En producción", tab: "En producción" },
  { value: "shipped", label: "Enviado", tab: "Enviados" },
  { value: "delivered", label: "Entregado", tab: "Entregados" },
  { value: "rejected", label: "Rechazado", tab: "Rechazados" },
]

const ORDERS_PER_PAGE = 20

/** Page numbers to show, with "…" gaps: 1 … 4 5 6 … 12 */
const paginationItems = (current: number, total: number): (number | "…")[] => {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
  const pages = new Set([1, total, current - 1, current, current + 1].filter((p) => p >= 1 && p <= total))
  const sorted = Array.from(pages).sort((a, b) => a - b)
  const items: (number | "…")[] = []
  sorted.forEach((page, i) => {
    if (i > 0 && page - sorted[i - 1] > 1) items.push("…")
    items.push(page)
  })
  return items
}

const ORDER_STATUS_LABEL: Record<string, string> = Object.fromEntries(
  ORDER_STATUS_OPTIONS.map((option) => [option.value, option.label]),
)

/** $25000 -> $25.000 */
const formatPrice = (amount: number | string | null | undefined) =>
  `$${Number(amount ?? 0).toLocaleString("es-AR", { maximumFractionDigits: 2 })}`

/** Lowercase without accents, so "Maria" finds "María". */
const normalizeSearch = (value: unknown) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()

const orderItemsSummary = (items: any[] | null | undefined) => {
  if (!Array.isArray(items) || items.length === 0) return null
  const quantity = items.reduce((sum, item) => sum + (Number(item.quantity) || 1), 0)
  const names = items.map((item) => item.product_name || item.name).filter(Boolean)
  return `${quantity} ${quantity === 1 ? "prenda" : "prendas"}${names.length ? ` · ${names.join(", ")}` : ""}`
}

export default function AdminPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [mounted, setMounted] = useState(false)
  const [supabase, setSupabase] = useState<ReturnType<typeof createClient> | null>(null)

  // Drag and drop sensors
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const [activeTab, setActiveTab] = useState<"orders" | "products" | "categories" | "clubs" | "organizations" | "carousel">("orders")
  const [loading, setLoading] = useState(true)
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [loginError, setLoginError] = useState("")
  const [alertModal, setAlertModal] = useState<{
    isOpen: boolean
    message: string
    type: "success" | "error" | "info"
  }>({
    isOpen: false,
    message: "",
    type: "info",
  })

  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean
    title: string
    message: string
    onConfirm: () => void
    confirmText?: string
    variant?: "danger" | "warning" | "info"
  }>({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: () => {},
  })

  // Orders state
  const [orders, setOrders] = useState<any[]>([])
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null)
  const [showUnpaidOrders, setShowUnpaidOrders] = useState(false)
  const [orderStatusFilter, setOrderStatusFilter] = useState("all")
  const [orderSearch, setOrderSearch] = useState("")
  const [orderClubFilter, setOrderClubFilter] = useState("all") // "all" | "none" | club id
  const [orderPage, setOrderPage] = useState(1)

  // Any filter change starts again from the first page
  useEffect(() => {
    setOrderPage(1)
  }, [orderStatusFilter, orderSearch, orderClubFilter, showUnpaidOrders])

  const [products, setProducts] = useState<any[]>([])

  const [carouselImages, setCarouselImages] = useState<any[]>([])

  const [newProduct, setNewProduct] = useState({
    name: "",
    category: "",
    description: "",
    price: 0,
    price_on_request: false,
    image_url: "",
    images: [] as string[],
    image_positions: [] as Array<{ x: number; y: number; scale: number }>,
    sizes: [] as string[],
    fabrics: {} as Record<string, number>,
    lead_time: "7-10 días",
    active: true,
    club_ids: [] as number[],
    name_field_enabled: false,
    number_field_enabled: false,
    discount_enabled: false,
    discount_percent: 0,
    discount_ends_at: "",
  })
  const [editingProduct, setEditingProduct] = useState<number | null>(null)
  const [isProductModalOpen, setIsProductModalOpen] = useState(false)

  // Temporary input states for sizes and fabrics
  const [sizesInput, setSizesInput] = useState("")
  const [fabricEntries, setFabricEntries] = useState<Array<{ name: string; price: string }>>([
    { name: "", price: "" },
  ])

  const [newCarouselImage, setNewCarouselImage] = useState({
    title: "",
    description: "",
    image_url: "",
    cta_text: "",
    cta_link: "",
  })
  const [editingCarouselImage, setEditingCarouselImage] = useState<number | null>(null)
  const [isCarouselModalOpen, setIsCarouselModalOpen] = useState(false)

  const [categories, setCategories] = useState<any[]>([])
  const [newCategory, setNewCategory] = useState({
    name: "",
    description: "",
    image_url: "",
    order_index: 0,
  })
  const [editingCategory, setEditingCategory] = useState<number | null>(null)
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false)

  const [clubs, setClubs] = useState<any[]>([])
  const [newClub, setNewClub] = useState({
    name: "",
    slug: "",
    description: "",
    logo_url: "",
    order_index: 0,
    client_type: "club" as "club" | "organization",
    background_type: "color",
    background_value: "#1a1a1a",
    background_image_url: "",
    email: "",
  })
  const [editingClub, setEditingClub] = useState<number | null>(null)
  const [isClubModalOpen, setIsClubModalOpen] = useState(false)
  const [selectedClubForProducts, setSelectedClubForProducts] = useState<number | null>(null)
  const [clubProducts, setClubProducts] = useState<number[]>([])

  const [organizations, setOrganizations] = useState<any[]>([])
  const [newOrganization, setNewOrganization] = useState({
    name: "",
    slug: "",
    description: "",
    logo_url: "",
    order_index: 0,
    client_type: "organization" as "club" | "organization",
    background_type: "color",
    background_value: "#1a1a1a",
    background_image_url: "",
  })
  const [editingOrganization, setEditingOrganization] = useState<number | null>(null)
  const [isOrganizationModalOpen, setIsOrganizationModalOpen] = useState(false)

  useEffect(() => {
    setMounted(true)
    setSupabase(createClient())
  }, [])

  // Sincronizar tab con URL query parameter
  useEffect(() => {
    const tab = searchParams.get('tab')
    if (tab && ['orders', 'products', 'categories', 'clubs', 'organizations', 'carousel'].includes(tab)) {
      setActiveTab(tab as "orders" | "products" | "categories" | "clubs" | "organizations" | "carousel")
    }
  }, [searchParams])

  useEffect(() => {
    if (!supabase) return

    const checkAuth = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      setIsLoggedIn(!!session)
      setLoading(false)
    }
    checkAuth()
  }, [supabase])

  useEffect(() => {
    if (isLoggedIn) {
      loadCategories()
      loadProducts()
      loadClubs()
      loadOrganizations()
      loadCarouselImages()
      loadOrders()
    }
  }, [isLoggedIn])

  const loadCategories = async () => {
    try {
      const response = await fetch("/api/categories")
      const data = await response.json()
      if (data.categories) {
        setCategories(data.categories)
      }
    } catch (error) {
      console.error("Error loading categories:", error)
    }
  }

  const loadProducts = async () => {
    try {
      const response = await fetch("/api/products")
      const data = await response.json()
      if (data.products) {
        setProducts(data.products)
      }
    } catch (error) {
      console.error("Error loading products:", error)
    }
  }

  const loadCarouselImages = async () => {
    try {
      const response = await fetch("/api/carousel")
      const data = await response.json()
      if (data.carouselImages) {
        setCarouselImages(data.carouselImages)
      }
    } catch (error) {
      console.error("Error loading carousel images:", error)
    }
  }

  const loadOrders = async () => {
    try {
      const response = await fetch("/api/orders")
      const data = await response.json()
      if (data.orders) {
        // Older webhook versions stored approved payments as "paid"
        setOrders(data.orders.map((o: any) => (o.status === "paid" ? { ...o, status: "approved" } : o)))
      }
    } catch (error) {
      console.error("Error loading orders:", error)
    }
  }

  const handleLogin = async () => {
    setLoading(true)
    setLoginError("")
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (error) {
      setLoginError(
        error.code === "invalid_credentials"
          ? "El email o la contraseña son incorrectos."
          : "No se pudo iniciar sesión. Intentá nuevamente."
      )
    } else {
      setIsLoggedIn(true)
      setEmail("")
      setPassword("")
    }
    setLoading(false)
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
    setIsLoggedIn(false)
  }

  const changeTab = (tab: "orders" | "products" | "categories" | "clubs" | "organizations" | "carousel") => {
    setActiveTab(tab)
    router.push(`/admin?tab=${tab}`)
  }

  const updateOrderStatus = async (orderId: number, newStatus: string) => {
    console.log("Updating order status:", orderId, newStatus)
    try {
      const response = await fetch(`/api/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      })

      if (!response.ok) {
        throw new Error("Error al actualizar estado")
      }

      // Actualizar estado local después de éxito en API
      setOrders((prev) =>
        prev.map((order) =>
          order.id === orderId ? { ...order, status: newStatus } : order
        )
      )

      // Actualizar selectedOrder si es la que está abierta en el modal
      setSelectedOrder((prev: any) =>
        prev?.id === orderId ? { ...prev, status: newStatus } : prev
      )

      setAlertModal({
        isOpen: true,
        message: "Estado actualizado exitosamente",
        type: "success",
      })
    } catch (error) {
      setAlertModal({
        isOpen: true,
        message: "Error al actualizar el estado del pedido",
        type: "error",
      })
    }
  }

  // A Mercado Pago order is created when the buyer is sent to pay. Until
  // Mercado Pago confirms the payment it must not look like a real order.
  const isUnpaidOrder = (order: any) =>
    order.payment_method === "mercado_pago" && order.payment_status !== "approved" && order.status === "pending"

  const unpaidOrdersCount = orders.filter(isUnpaidOrder).length

  const clubNameById: Record<string, string> = Object.fromEntries(
    [...clubs, ...organizations].map((club: any) => [String(club.id), club.name]),
  )
  const clubFilterOptions = Array.from(new Set(orders.map((order) => order.club_id).filter(Boolean).map(String)))
    .map((id) => ({ id, name: clubNameById[id] ?? `Club #${id}` }))
    .sort((a, b) => a.name.localeCompare(b.name, "es"))
  const hasOrdersWithoutClub = orders.some((order) => !order.club_id)

  const orderSearchTerm = normalizeSearch(orderSearch.trim())
  const orderSearchDigits = orderSearch.replace(/\D/g, "")
  const matchesOrderSearch = (order: any) => {
    if (!orderSearchTerm) return true
    const textMatch = [order.order_number, order.customer_name, order.customer_email, order.customer_phone].some(
      (field) => normalizeSearch(field).includes(orderSearchTerm),
    )
    // Phones are typed in many formats: compare digits only
    const phoneMatch =
      orderSearchDigits.length >= 3 && String(order.customer_phone ?? "").replace(/\D/g, "").includes(orderSearchDigits)
    return textMatch || phoneMatch
  }
  const matchesOrderClub = (order: any) =>
    orderClubFilter === "all" ||
    (orderClubFilter === "none" ? !order.club_id : String(order.club_id) === orderClubFilter)

  // Every filter except the status tab: the tab counters are computed from this
  const filteredOrders = orders
    .filter((order) => showUnpaidOrders || !isUnpaidOrder(order))
    .filter(matchesOrderSearch)
    .filter(matchesOrderClub)
  const orderStatusCounts = filteredOrders.reduce<Record<string, number>>((counts, order) => {
    counts[order.status] = (counts[order.status] ?? 0) + 1
    return counts
  }, {})
  const visibleOrders =
    orderStatusFilter === "all" ? filteredOrders : filteredOrders.filter((order) => order.status === orderStatusFilter)
  const hasActiveOrderFilters = orderStatusFilter !== "all" || !!orderSearchTerm || orderClubFilter !== "all"

  const orderTotalPages = Math.max(1, Math.ceil(visibleOrders.length / ORDERS_PER_PAGE))
  const currentOrderPage = Math.min(orderPage, orderTotalPages)
  const orderPageStart = (currentOrderPage - 1) * ORDERS_PER_PAGE
  const pagedOrders = visibleOrders.slice(orderPageStart, orderPageStart + ORDERS_PER_PAGE)

  const goToOrderPage = (page: number) => {
    setOrderPage(Math.min(Math.max(1, page), orderTotalPages))
    document.getElementById("orders-list-top")?.scrollIntoView({ behavior: "smooth", block: "start" })
  }

  const clearOrderFilters = () => {
    setOrderStatusFilter("all")
    setOrderSearch("")
    setOrderClubFilter("all")
  }

  // Changing the status emails the customer (and clubs), so ask first
  const requestOrderStatusChange = (order: any, newStatus: string) => {
    if (newStatus === order.status) return
    setConfirmDialog({
      isOpen: true,
      title: `¿Pasar a "${ORDER_STATUS_LABEL[newStatus] ?? newStatus}"?`,
      message: `Pedido ${order.order_number} de ${order.customer_name}: pasa de "${
        ORDER_STATUS_LABEL[order.status] ?? order.status
      }" a "${ORDER_STATUS_LABEL[newStatus] ?? newStatus}". Se le va a avisar por mail al cliente${
        newStatus !== "pending" ? " y a los clubes relacionados" : ""
      }.`,
      confirmText: "Cambiar estado",
      variant: "warning",
      onConfirm: () => updateOrderStatus(order.id, newStatus),
    })
  }

  const PAYMENT_STATUS_LABELS: Record<string, string> = {
    approved: "Pago aprobado",
    pending: "Sin pago",
    in_process: "Pago en revisión",
    authorized: "Pago autorizado",
    in_mediation: "Pago en disputa",
    rejected: "Pago rechazado",
    cancelled: "Pago cancelado",
    refunded: "Pago devuelto",
    charged_back: "Contracargo",
  }

  // Payment status to show for an order, or null when there is nothing reliable
  // to say. Orders that never received a payment from Mercado Pago (no payment
  // id) but were already moved past "pending" by the admin were confirmed by
  // hand: calling them "Sin pago" would be wrong.
  const paymentStatusOf = (order: any): string | null => {
    if (order.payment_method !== "mercado_pago") return null
    if (!order.mercado_pago_payment_id && order.status !== "pending") return null
    return order.payment_status || "pending"
  }

  const paymentBadge = (order: any) => {
    const status = paymentStatusOf(order)
    if (!status) return null
    const color =
      status === "approved"
        ? "bg-green-100 text-green-800"
        : ["rejected", "cancelled", "refunded", "charged_back"].includes(status)
          ? "bg-red-100 text-red-800"
          : "bg-yellow-100 text-yellow-800"
    return (
      <span className={`inline-block mt-1 px-2 py-0.5 rounded text-xs font-semibold ${color}`}>
        {PAYMENT_STATUS_LABELS[status] ?? status}
      </span>
    )
  }

  const exportOrdersToXLSX = () => {
    if (visibleOrders.length === 0) return

    const STATUS_LABELS: Record<string, string> = {
      pending: "Pendiente",
      approved: "Aprobado",
      in_production: "En producción",
      shipped: "Enviado",
      delivered: "Entregado",
      rejected: "Rechazado",
    }

    const DELIVERY_LABELS: Record<string, string> = {
      club: "Retiro en club",
      correo: "Envío por correo",
    }

    const rows: Record<string, any>[] = []

    for (const order of visibleOrders) {
      const baseRow = {
        "N° Pedido": order.order_number,
        "Fecha": new Date(order.created_at).toLocaleString("es-AR", {
          dateStyle: "short",
          timeStyle: "short",
        }),
        "Cliente": order.customer_name,
        "Email": order.customer_email,
        "Teléfono": order.customer_phone ?? "",
        "Provincia": order.customer_province ?? "",
        "Localidad": order.customer_locality ?? "",
        "CP": order.customer_cp ?? "",
        "Dirección": order.customer_address ?? "",
        "Método de entrega": DELIVERY_LABELS[order.delivery_method] ?? order.delivery_method ?? "",
        "Estado": STATUS_LABELS[order.status] ?? order.status,
        "Pago": (() => {
          const status = paymentStatusOf(order)
          return status ? PAYMENT_STATUS_LABELS[status] ?? status : ""
        })(),
        "Método de pago": order.payment_method ?? "",
        "Total": order.total_amount,
        "Notas": order.notes ?? "",
      }

      const items =
        Array.isArray(order.items) && order.items.length > 0 ? order.items : [null]

      for (const item of items) {
        const rawUnitPrice = item?.unit_price ?? item?.price
        const unitPrice = rawUnitPrice != null && rawUnitPrice !== "" ? Number(rawUnitPrice) : null
        const quantity = item?.quantity != null ? Number(item.quantity) : null
        rows.push({
          ...baseRow,
          "Producto": item?.product_name ?? item?.name ?? "",
          "Cantidad": item?.quantity ?? "",
          "Talle": item?.size ?? "",
          "Color": item?.color ?? "",
          "Tela": item?.fabric ?? "",
          "Precio unitario": unitPrice ?? "",
          "Subtotal": unitPrice != null && quantity != null ? unitPrice * quantity : "",
          "Nombre personalización": item?.personalization_name ?? item?.personalizationName ?? "",
          "Número personalización": item?.personalization_number ?? item?.personalizationNumber ?? "",
          "Texto personalización": item?.customization_text ?? item?.customText ?? "",
        })
      }
    }

    const worksheet = XLSX.utils.json_to_sheet(rows)
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, worksheet, "Pedidos")

    const colWidths = Object.keys(rows[0] ?? {}).map((key) => ({
      wch: Math.max(key.length + 2, 12),
    }))
    worksheet["!cols"] = colWidths

    const filename = `pedidos-${new Date().toISOString().slice(0, 10)}.xlsx`
    XLSX.writeFile(workbook, filename)
  }

  const downloadOrderPDF = (order: any) => {
    const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" })

    const RED: [number, number, number] = [196, 58, 47]
    const BLACK: [number, number, number] = [26, 26, 26]
    const GRAY: [number, number, number] = [100, 100, 100]

    const STATUS_LABELS: Record<string, string> = {
      pending: "Pendiente",
      approved: "Aprobado",
      in_production: "En producción",
      shipped: "Enviado",
      delivered: "Entregado",
      rejected: "Rechazado",
    }

    const DELIVERY_LABELS: Record<string, string> = {
      club: "Retiro en club",
      correo: "Envío por correo",
    }

    let y = 20

    // Header
    doc.setFontSize(22)
    doc.setTextColor(...RED)
    doc.setFont("helvetica", "bold")
    doc.text("GROS INDUMENTARIA", 14, y)

    y += 8
    doc.setFontSize(13)
    doc.setTextColor(...BLACK)
    doc.text(`Pedido ${order.order_number}`, 14, y)

    y += 6
    doc.setFontSize(9)
    doc.setTextColor(...GRAY)
    doc.text(
      new Date(order.created_at).toLocaleString("es-AR", {
        dateStyle: "long",
        timeStyle: "short",
      }),
      14,
      y
    )

    y += 10
    doc.setDrawColor(220, 220, 220)
    doc.line(14, y, 196, y)
    y += 8

    const sectionTitle = (label: string) => {
      doc.setFontSize(8)
      doc.setFont("helvetica", "bold")
      doc.setTextColor(...GRAY)
      doc.text(label.toUpperCase(), 14, y)
      y += 5
    }

    const field = (label: string, value: string) => {
      if (!value) return
      doc.setFontSize(10)
      doc.setFont("helvetica", "bold")
      doc.setTextColor(...BLACK)
      doc.text(`${label}: `, 14, y)
      const labelWidth = doc.getTextWidth(`${label}: `)
      doc.setFont("helvetica", "normal")
      doc.text(value, 14 + labelWidth, y)
      y += 5.5
    }

    // Customer
    sectionTitle("Cliente")
    field("Nombre", order.customer_name)
    field("Email", order.customer_email)
    if (order.customer_phone) field("Teléfono", order.customer_phone)
    if (order.customer_province) field("Provincia", order.customer_province)
    if (order.customer_locality) field("Localidad", order.customer_locality)
    if (order.customer_cp) field("Código Postal", order.customer_cp)
    if (order.customer_address) field("Dirección", order.customer_address)

    y += 4
    doc.line(14, y, 196, y)
    y += 8

    // Delivery & Status
    sectionTitle("Entrega y Estado")
    field(
      "Método de entrega",
      DELIVERY_LABELS[order.delivery_method] ?? order.delivery_method ?? ""
    )
    field("Estado", STATUS_LABELS[order.status] ?? order.status)
    field("Método de pago", order.payment_method ?? "")

    y += 4
    doc.line(14, y, 196, y)
    y += 8

    // Items table
    sectionTitle("Productos")
    y += 2

    const hasPersonalization = (order.items ?? []).some(
      (item: any) =>
        item.personalization_name || item.personalizationName ||
        item.personalization_number || item.personalizationNumber ||
        item.customization_text || item.customText
    )

    const head = hasPersonalization
      ? [["Producto", "Cant.", "Talle", "Color", "Tela", "Personalización", "P. Unit."]]
      : [["Producto", "Cant.", "Talle", "Color", "Tela", "P. Unit."]]

    const body = (order.items ?? []).map((item: any) => {
      const personalization = [
        (item.personalization_name || item.personalizationName)
          ? `Nombre: ${item.personalization_name ?? item.personalizationName}` : "",
        (item.personalization_number || item.personalizationNumber)
          ? `Nro: ${item.personalization_number ?? item.personalizationNumber}` : "",
        item.customization_text ?? item.customText ?? "",
      ]
        .filter(Boolean)
        .join(" / ")

      const row = [
        item.product_name ?? item.name ?? "",
        String(item.quantity ?? ""),
        item.size ?? "",
        item.color ?? "",
        item.fabric ?? "",
        (item.unit_price ?? item.price) != null ? formatPrice(item.unit_price ?? item.price) : "",
      ]

      if (hasPersonalization) {
        row.splice(5, 0, personalization)
      }

      return row
    })

    autoTable(doc, {
      startY: y,
      head,
      body,
      theme: "grid",
      headStyles: {
        fillColor: RED,
        textColor: [255, 255, 255],
        fontStyle: "bold",
        fontSize: 9,
      },
      bodyStyles: { fontSize: 9, textColor: BLACK },
      alternateRowStyles: { fillColor: [250, 250, 250] },
      margin: { left: 14, right: 14 },
    })

    y = (doc as any).lastAutoTable.finalY + 8

    // Total
    doc.setFontSize(12)
    doc.setFont("helvetica", "bold")
    doc.setTextColor(...RED)
    const totalText = `Total: ${formatPrice(order.total_amount)}`
    const totalWidth = doc.getTextWidth(totalText)
    doc.text(totalText, 196 - totalWidth, y)

    // Notes
    if (order.notes) {
      y += 10
      doc.line(14, y, 196, y)
      y += 8
      sectionTitle("Notas")
      doc.setFontSize(9)
      doc.setFont("helvetica", "normal")
      doc.setTextColor(...BLACK)
      const splitNotes = doc.splitTextToSize(order.notes, 182)
      doc.text(splitNotes, 14, y)
    }

    doc.save(`pedido-${order.order_number}.pdf`)
  }

  const discountIsInvalid = () =>
    newProduct.discount_enabled &&
    !newProduct.price_on_request &&
    (!(newProduct.discount_percent >= 1) || newProduct.discount_percent > 90)

  const addProduct = async () => {
    // Validate required fields - price is only required if not "price on request"
    if (!newProduct.name || !newProduct.category || (!newProduct.price_on_request && newProduct.price <= 0)) {
      setAlertModal({
        isOpen: true,
        message: "Por favor completa todos los campos requeridos",
        type: "error",
      })
      return
    }
    if (discountIsInvalid()) {
      setAlertModal({ isOpen: true, message: "El descuento debe estar entre 1% y 90%", type: "error" })
      return
    }

    try {
      // Separate club_ids from product data
      const { club_ids, discount_enabled, ...productData } = newProduct
      if (!discount_enabled || productData.price_on_request) {
        productData.discount_percent = 0
        productData.discount_ends_at = ""
      }

      const response = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(productData),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || "Error al crear producto")
      }

      // Now associate the product with the selected clubs
      if (club_ids.length > 0 && data.product?.id) {
        for (const clubId of club_ids) {
          try {
            await fetch(`/api/clubs/${clubId}/products`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ product_ids: [data.product.id] }),
            })
          } catch (clubError) {
            console.error(`Error associating product with club ${clubId}:`, clubError)
          }
        }
      }

      setAlertModal({
        isOpen: true,
        message: "Producto creado exitosamente",
        type: "success",
      })
      setNewProduct({
        name: "",
        category: "",
        description: "",
        price: 0,
        price_on_request: false,
        image_url: "",
        images: [],
        image_positions: [],
        sizes: [],
        fabrics: {},
        lead_time: "7-10 días",
        active: true,
        club_ids: [],
        name_field_enabled: false,
        number_field_enabled: false,
        discount_enabled: false,
        discount_percent: 0,
        discount_ends_at: "",
      })
      setSizesInput("")
      setFabricEntries([{ name: "", price: "" }])
      setIsProductModalOpen(false)
      loadProducts()
    } catch (error) {
      setAlertModal({
        isOpen: true,
        message: error instanceof Error ? error.message : "Error al crear producto",
        type: "error",
      })
    }
  }

  const updateProduct = async (id: number) => {
    if (discountIsInvalid()) {
      setAlertModal({ isOpen: true, message: "El descuento debe estar entre 1% y 90%", type: "error" })
      return
    }
    try {
      // Separate club_ids from product data
      const { club_ids, discount_enabled, ...productData } = newProduct
      if (!discount_enabled || productData.price_on_request) {
        productData.discount_percent = 0
        productData.discount_ends_at = ""
      }

      const response = await fetch(`/api/products/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(productData),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || "Error al actualizar producto")
      }

      // Update club associations
      // First, get current clubs for this product
      const currentClubsResponse = await fetch(`/api/products/${id}/clubs`)
      const currentClubsData = await currentClubsResponse.json()
      const currentClubIds = currentClubsData.clubs?.map((c: any) => c.id) || []

      // Find clubs to remove
      const toRemove = currentClubIds.filter((clubId: number) => !club_ids.includes(clubId))
      // Find clubs to add
      const toAdd = club_ids.filter((clubId: number) => !currentClubIds.includes(clubId))

      // Remove from clubs
      for (const clubId of toRemove) {
        try {
          await fetch(`/api/clubs/${clubId}/products?product_id=${id}`, {
            method: "DELETE",
          })
        } catch (clubError) {
          console.error(`Error removing product from club ${clubId}:`, clubError)
        }
      }

      // Add to clubs
      for (const clubId of toAdd) {
        try {
          await fetch(`/api/clubs/${clubId}/products`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ product_ids: [id] }),
          })
        } catch (clubError) {
          console.error(`Error adding product to club ${clubId}:`, clubError)
        }
      }

      setAlertModal({
        isOpen: true,
        message: "Producto actualizado exitosamente",
        type: "success",
      })
      setNewProduct({
        name: "",
        category: "",
        description: "",
        price: 0,
        price_on_request: false,
        image_url: "",
        images: [],
        image_positions: [],
        sizes: [],
        fabrics: {},
        lead_time: "7-10 días",
        active: true,
        club_ids: [],
        name_field_enabled: false,
        number_field_enabled: false,
        discount_enabled: false,
        discount_percent: 0,
        discount_ends_at: "",
      })
      setSizesInput("")
      setFabricEntries([{ name: "", price: "" }])
      setEditingProduct(null)
      setIsProductModalOpen(false)
      loadProducts()
    } catch (error) {
      setAlertModal({
        isOpen: true,
        message: error instanceof Error ? error.message : "Error al actualizar producto",
        type: "error",
      })
    }
  }

  const deleteProduct = async (id: number) => {
    setConfirmDialog({
      isOpen: true,
      title: "Eliminar Producto",
      message: "¿Estás seguro de que deseas eliminar este producto? Esta acción no se puede deshacer.",
      onConfirm: async () => {
        try {
          const response = await fetch(`/api/products/${id}`, {
            method: "DELETE",
          })

          if (!response.ok) {
            const data = await response.json()
            throw new Error(data.error || "Error al eliminar producto")
          }

          setAlertModal({
            isOpen: true,
            message: "Producto eliminado exitosamente",
            type: "success",
          })
          loadProducts()
        } catch (error) {
          setAlertModal({
            isOpen: true,
            message: error instanceof Error ? error.message : "Error al eliminar producto",
            type: "error",
          })
        }
      },
    })
  }

  const startEditProduct = async (product: any) => {
    setEditingProduct(product.id)

    // Load clubs associated with this product
    let productClubIds: number[] = []
    try {
      const clubsResponse = await fetch(`/api/products/${product.id}/clubs`)
      const clubsData = await clubsResponse.json()
      if (clubsData.clubs) {
        productClubIds = clubsData.clubs.map((c: any) => c.id)
      }
    } catch (error) {
      console.error("Error loading product clubs:", error)
    }

    setNewProduct({
      name: product.name,
      category: product.category,
      description: product.description || "",
      price: product.price,
      image_url: product.image_url || "",
      images: product.images || (product.image_url ? [product.image_url] : []),
      image_positions: product.image_positions || [],
      sizes: product.sizes || [],
      fabrics: product.fabrics || {},
      lead_time: product.lead_time || "7-10 días",
      active: product.active !== undefined ? product.active : true,
      club_ids: productClubIds,
      name_field_enabled: product.name_field_enabled || false,
      number_field_enabled: product.number_field_enabled || false,
      price_on_request: product.price_on_request || false,
      discount_enabled: Number(product.discount_percent) > 0,
      discount_percent: product.discount_percent ? Number(product.discount_percent) : 0,
      discount_ends_at: discountEndDateInput(product.discount_ends_at),
    })
    // Populate input fields for editing
    setSizesInput(Array.isArray(product.sizes) ? product.sizes.join(", ") : "")

    // Convert fabrics object to array of entries for editing
    const fabricsObj = product.fabrics || {}
    if (Object.keys(fabricsObj).length > 0) {
      setFabricEntries(
        Object.entries(fabricsObj).map(([name, price]) => ({
          name,
          price: String(price),
        }))
      )
    } else {
      setFabricEntries([{ name: "", price: "" }])
    }
    setIsProductModalOpen(true)
  }

  const cancelEditProduct = () => {
    setEditingProduct(null)
    setNewProduct({
      name: "",
      category: "",
      description: "",
      price: 0,
      price_on_request: false,
      image_url: "",
      images: [],
      image_positions: [],
      sizes: [],
      fabrics: {},
      lead_time: "7-10 días",
      active: true,
      club_ids: [],
      name_field_enabled: false,
      number_field_enabled: false,
      discount_enabled: false,
      discount_percent: 0,
      discount_ends_at: "",
    })
    setSizesInput("")
    setFabricEntries([{ name: "", price: "" }])
    setIsProductModalOpen(false)
  }

  const toggleProductActive = async (id: number, currentActive: boolean) => {
    try {
      const response = await fetch(`/api/products/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !currentActive }),
      })

      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || "Error al actualizar estado del producto")
      }

      setAlertModal({
        isOpen: true,
        message: `Producto ${!currentActive ? "activado" : "desactivado"} exitosamente`,
        type: "success",
      })
      loadProducts()
    } catch (error) {
      setAlertModal({
        isOpen: true,
        message: error instanceof Error ? error.message : "Error al actualizar estado",
        type: "error",
      })
    }
  }

  const addCarouselImage = async () => {
    if (!newCarouselImage.title || !newCarouselImage.image_url) {
      setAlertModal({
        isOpen: true,
        message: "Por favor completa título e imagen",
        type: "error",
      })
      return
    }

    try {
      const response = await fetch("/api/carousel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...newCarouselImage,
          order_index: carouselImages.length,
          active: true,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || "Error al crear imagen del carrusel")
      }

      setAlertModal({
        isOpen: true,
        message: "Imagen del carrusel creada exitosamente",
        type: "success",
      })
      setNewCarouselImage({
        title: "",
        description: "",
        image_url: "",
        cta_text: "",
        cta_link: "",
      })
      setIsCarouselModalOpen(false)
      loadCarouselImages()
    } catch (error) {
      setAlertModal({
        isOpen: true,
        message: error instanceof Error ? error.message : "Error al crear imagen del carrusel",
        type: "error",
      })
    }
  }

  const updateCarouselImage = async (id: number) => {
    if (!newCarouselImage.title || !newCarouselImage.image_url) {
      setAlertModal({
        isOpen: true,
        message: "Por favor completa título e imagen",
        type: "error",
      })
      return
    }

    try {
      const response = await fetch(`/api/carousel/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newCarouselImage),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || "Error al actualizar imagen del carrusel")
      }

      setAlertModal({
        isOpen: true,
        message: "Imagen del carrusel actualizada exitosamente",
        type: "success",
      })
      setNewCarouselImage({
        title: "",
        description: "",
        image_url: "",
        cta_text: "",
        cta_link: "",
      })
      setEditingCarouselImage(null)
      setIsCarouselModalOpen(false)
      loadCarouselImages()
    } catch (error) {
      setAlertModal({
        isOpen: true,
        message: error instanceof Error ? error.message : "Error al actualizar imagen del carrusel",
        type: "error",
      })
    }
  }

  const startEditCarouselImage = (image: any) => {
    setEditingCarouselImage(image.id)
    setNewCarouselImage({
      title: image.title,
      description: image.description || "",
      image_url: image.image_url || "",
      cta_text: image.cta_text || "",
      cta_link: image.cta_link || "",
    })
    setIsCarouselModalOpen(true)
  }

  const cancelEditCarouselImage = () => {
    setEditingCarouselImage(null)
    setNewCarouselImage({
      title: "",
      description: "",
      image_url: "",
      cta_text: "",
      cta_link: "",
    })
    setIsCarouselModalOpen(false)
  }

  const deleteCarouselImage = async (imageId: number) => {
    setConfirmDialog({
      isOpen: true,
      title: "Eliminar Imagen",
      message: "¿Estás seguro de que deseas eliminar esta imagen del carrusel? Esta acción no se puede deshacer.",
      onConfirm: async () => {
        try {
          const response = await fetch(`/api/carousel/${imageId}`, {
            method: "DELETE",
          })

          if (!response.ok) {
            const data = await response.json()
            throw new Error(data.error || "Error al eliminar imagen del carrusel")
          }

          setAlertModal({
            isOpen: true,
            message: "Imagen del carrusel eliminada exitosamente",
            type: "success",
          })
          loadCarouselImages()
        } catch (error) {
          setAlertModal({
            isOpen: true,
            message: error instanceof Error ? error.message : "Error al eliminar imagen del carrusel",
            type: "error",
          })
        }
      },
    })
  }

  const updateCarouselOrder = async (imageId: number, direction: "up" | "down") => {
    const index = carouselImages.findIndex((img) => img.id === imageId)
    if (direction === "up" && index > 0) {
      const newOrder = carouselImages[index - 1].order_index
      await fetch(`/api/carousel/${imageId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_index: newOrder }),
      })
      await fetch(`/api/carousel/${carouselImages[index - 1].id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_index: carouselImages[index].order_index }),
      })
      loadCarouselImages()
    } else if (direction === "down" && index < carouselImages.length - 1) {
      const newOrder = carouselImages[index + 1].order_index
      await fetch(`/api/carousel/${imageId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_index: newOrder }),
      })
      await fetch(`/api/carousel/${carouselImages[index + 1].id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_index: carouselImages[index].order_index }),
      })
      loadCarouselImages()
    }
  }

  const addCategory = async () => {
    if (!newCategory.name) {
      setAlertModal({
        isOpen: true,
        message: "Por favor completa el nombre de la categoría",
        type: "error",
      })
      return
    }

    try {
      const response = await fetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newCategory),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || "Error al crear categoría")
      }

      setAlertModal({
        isOpen: true,
        message: "Categoría creada exitosamente",
        type: "success",
      })
      setNewCategory({ name: "", description: "", image_url: "", order_index: 0 })
      setIsCategoryModalOpen(false)
      loadCategories()
    } catch (error) {
      setAlertModal({
        isOpen: true,
        message: error instanceof Error ? error.message : "Error al crear categoría",
        type: "error",
      })
    }
  }

  const updateCategory = async (id: number) => {
    try {
      const response = await fetch(`/api/categories/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newCategory),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || "Error al actualizar categoría")
      }

      setAlertModal({
        isOpen: true,
        message: "Categoría actualizada exitosamente",
        type: "success",
      })
      setNewCategory({ name: "", description: "", image_url: "", order_index: 0 })
      setEditingCategory(null)
      setIsCategoryModalOpen(false)
      loadCategories()
    } catch (error) {
      setAlertModal({
        isOpen: true,
        message: error instanceof Error ? error.message : "Error al actualizar categoría",
        type: "error",
      })
    }
  }

  const deleteCategory = async (id: number) => {
    setConfirmDialog({
      isOpen: true,
      title: "Eliminar Categoría",
      message: "¿Estás seguro de que deseas eliminar esta categoría? Esta acción no se puede deshacer.",
      onConfirm: async () => {
        try {
          const response = await fetch(`/api/categories/${id}`, {
            method: "DELETE",
          })

          if (!response.ok) {
            const data = await response.json()
            throw new Error(data.error || "Error al eliminar categoría")
          }

          setAlertModal({
            isOpen: true,
            message: "Categoría eliminada exitosamente",
            type: "success",
          })
          loadCategories()
        } catch (error) {
          setAlertModal({
            isOpen: true,
            message: error instanceof Error ? error.message : "Error al eliminar categoría",
            type: "error",
          })
        }
      },
    })
  }

  const startEditCategory = (category: any) => {
    setEditingCategory(category.id)
    setNewCategory({
      name: category.name,
      description: category.description || "",
      image_url: category.image_url || "",
      order_index: category.order_index || 0,
    })
    setIsCategoryModalOpen(true)
  }

  const cancelEditCategory = () => {
    setEditingCategory(null)
    setNewCategory({ name: "", description: "", image_url: "", order_index: 0 })
    setIsCategoryModalOpen(false)
  }

  const updateCategoryOrder = async (categoryId: number, direction: "up" | "down") => {
    const index = categories.findIndex((cat) => cat.id === categoryId)
    if (direction === "up" && index > 0) {
      const newOrder = categories[index - 1].order_index
      await fetch(`/api/categories/${categoryId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_index: newOrder }),
      })
      await fetch(`/api/categories/${categories[index - 1].id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_index: categories[index].order_index }),
      })
      loadCategories()
    } else if (direction === "down" && index < categories.length - 1) {
      const newOrder = categories[index + 1].order_index
      await fetch(`/api/categories/${categoryId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_index: newOrder }),
      })
      await fetch(`/api/categories/${categories[index + 1].id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_index: categories[index].order_index }),
      })
      loadCategories()
    }
  }

  const loadClubs = async () => {
    try {
      const response = await fetch("/api/clubs?type=club")
      const data = await response.json()
      if (data.clubs) {
        setClubs(data.clubs)
      }
    } catch (error) {
      console.error("Error loading clubs:", error)
    }
  }

  const loadOrganizations = async () => {
    try {
      const response = await fetch("/api/clubs?type=organization")
      const data = await response.json()
      if (data.clubs) {
        setOrganizations(data.clubs)
      }
    } catch (error) {
      console.error("Error loading organizations:", error)
    }
  }

  const loadClubProducts = async (clubId: number) => {
    try {
      const response = await fetch(`/api/clubs/${clubId}/products`)
      const data = await response.json()
      if (data.products) {
        setClubProducts(data.products.map((p: any) => p.id))
      }
    } catch (error) {
      console.error("Error loading club products:", error)
    }
  }

  const addClub = async () => {
    if (!newClub.name) {
      setAlertModal({
        isOpen: true,
        message: "Por favor completa el nombre del club",
        type: "error",
      })
      return
    }

    try {
      // Generate slug from name if slug is empty
      const clubData = {
        ...newClub,
        slug: newClub.slug || newClub.name
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "")
      }

      const response = await fetch("/api/clubs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(clubData),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || "Error al crear club")
      }

      setAlertModal({
        isOpen: true,
        message: "Club creado exitosamente",
        type: "success",
      })
      setNewClub({ name: "", slug: "", description: "", logo_url: "", order_index: 0, client_type: "club", background_type: "color", background_value: "#1a1a1a", background_image_url: "", email: "" })
      setIsClubModalOpen(false)
      loadClubs()
    } catch (error) {
      setAlertModal({
        isOpen: true,
        message: error instanceof Error ? error.message : "Error al crear club",
        type: "error",
      })
    }
  }

  const updateClub = async (id: number) => {
    try {
      // Generate slug from name if slug is empty
      const clubData = {
        ...newClub,
        slug: newClub.slug || newClub.name
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "")
      }

      const response = await fetch(`/api/clubs/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(clubData),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || "Error al actualizar club")
      }

      setAlertModal({
        isOpen: true,
        message: "Club actualizado exitosamente",
        type: "success",
      })
      setNewClub({ name: "", slug: "", description: "", logo_url: "", order_index: 0, client_type: "club", background_type: "color", background_value: "#1a1a1a", background_image_url: "", email: "" })
      setEditingClub(null)
      setIsClubModalOpen(false)
      loadClubs()
    } catch (error) {
      setAlertModal({
        isOpen: true,
        message: error instanceof Error ? error.message : "Error al actualizar club",
        type: "error",
      })
    }
  }

  const deleteClub = async (id: number) => {
    setConfirmDialog({
      isOpen: true,
      title: "Eliminar Club",
      message: "¿Estás seguro de que deseas eliminar este club? Esta acción no se puede deshacer.",
      onConfirm: async () => {
        try {
          const response = await fetch(`/api/clubs/${id}`, {
            method: "DELETE",
          })

          if (!response.ok) {
            const data = await response.json()
            throw new Error(data.error || "Error al eliminar club")
          }

          setAlertModal({
            isOpen: true,
            message: "Club eliminado exitosamente",
            type: "success",
          })
          loadClubs()
        } catch (error) {
          setAlertModal({
            isOpen: true,
            message: error instanceof Error ? error.message : "Error al eliminar club",
            type: "error",
          })
        }
      },
    })
  }

  const startEditClub = (club: any) => {
    setEditingClub(club.id)
    setNewClub({
      name: club.name,
      slug: club.slug || "",
      description: club.description || "",
      logo_url: club.logo_url || "",
      order_index: club.order_index || 0,
      client_type: club.client_type || "club",
      background_type: club.background_type || "color",
      background_value: club.background_value || "#1a1a1a",
      background_image_url: club.background_image_url || "",
      email: club.email || "",
    })
    setIsClubModalOpen(true)
  }

  const cancelEditClub = () => {
    setEditingClub(null)
    setNewClub({
      name: "",
      slug: "",
      description: "",
      logo_url: "",
      order_index: 0,
      client_type: "club",
      background_type: "color",
      background_value: "#1a1a1a",
      background_image_url: "",
      email: "",
    })
    setIsClubModalOpen(false)
  }

  const updateClubOrder = async (clubId: number, direction: "up" | "down") => {
    const index = clubs.findIndex((c) => c.id === clubId)
    if (direction === "up" && index > 0) {
      const newOrder = clubs[index - 1].order_index
      await fetch(`/api/clubs/${clubId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_index: newOrder }),
      })
      await fetch(`/api/clubs/${clubs[index - 1].id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_index: clubs[index].order_index }),
      })
      loadClubs()
    } else if (direction === "down" && index < clubs.length - 1) {
      const newOrder = clubs[index + 1].order_index
      await fetch(`/api/clubs/${clubId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_index: newOrder }),
      })
      await fetch(`/api/clubs/${clubs[index + 1].id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_index: clubs[index].order_index }),
      })
      loadClubs()
    }
  }

  const toggleProductInClub = (productId: number) => {
    setClubProducts((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    )
  }

  const moveClubProduct = (index: number, direction: "up" | "down") => {
    setClubProducts((prev) => {
      const target = direction === "up" ? index - 1 : index + 1
      if (target < 0 || target >= prev.length) return prev
      const next = [...prev]
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
  }

  const closeClubProducts = () => {
    setSelectedClubForProducts(null)
    setClubProducts([])
  }

  const saveClubProducts = async () => {
    if (!selectedClubForProducts) return

    try {
      // First, get current products for the club
      const response = await fetch(`/api/clubs/${selectedClubForProducts}/products`)
      const data = await response.json()
      const currentProducts = data.products?.map((p: any) => p.id) || []

      // Find products to remove
      const toRemove = currentProducts.filter((id: number) => !clubProducts.includes(id))
      // Find products to add
      const toAdd = clubProducts.filter((id: number) => !currentProducts.includes(id))

      const ensureOk = async (res: Response) => {
        if (!res.ok) {
          const body = await res.json().catch(() => ({}))
          throw new Error(body.error || "Error al actualizar productos del club")
        }
      }

      // Remove products
      for (const productId of toRemove) {
        await ensureOk(
          await fetch(`/api/clubs/${selectedClubForProducts}/products?product_id=${productId}`, {
            method: "DELETE",
          })
        )
      }

      // Add products
      if (toAdd.length > 0) {
        await ensureOk(
          await fetch(`/api/clubs/${selectedClubForProducts}/products`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ product_ids: toAdd }),
          })
        )
      }

      // Save the display order
      if (clubProducts.length > 0) {
        await ensureOk(
          await fetch(`/api/clubs/${selectedClubForProducts}/products`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ product_ids: clubProducts }),
          })
        )
      }

      setAlertModal({
        isOpen: true,
        message: "Productos del club actualizados exitosamente",
        type: "success",
      })
      closeClubProducts()
    } catch (error) {
      setAlertModal({
        isOpen: true,
        message: error instanceof Error ? error.message : "Error al actualizar productos del club",
        type: "error",
      })
    }
  }

  // Organization CRUD functions
  const addOrganization = async () => {
    if (!newOrganization.name) {
      setAlertModal({
        isOpen: true,
        message: "Por favor completa el nombre de la organización",
        type: "error",
      })
      return
    }

    try {
      const orgData = {
        ...newOrganization,
        slug: newOrganization.slug || newOrganization.name
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, ""),
      }

      const response = await fetch("/api/clubs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(orgData),
      })
      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || "Error al crear organización")
      }

      setAlertModal({
        isOpen: true,
        message: "Organización creada exitosamente",
        type: "success",
      })
      setNewOrganization({ name: "", slug: "", description: "", logo_url: "", order_index: 0, client_type: "organization", background_type: "color", background_value: "#1a1a1a", background_image_url: "" })
      setIsOrganizationModalOpen(false)
      loadOrganizations()
    } catch (error) {
      setAlertModal({
        isOpen: true,
        message: error instanceof Error ? error.message : "Error al crear organización",
        type: "error",
      })
    }
  }

  const updateOrganization = async (id: number) => {
    try {
      const orgData = {
        ...newOrganization,
        slug: newOrganization.slug || newOrganization.name
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, ""),
      }

      const response = await fetch(`/api/clubs/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(orgData),
      })
      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || "Error al actualizar organización")
      }

      setAlertModal({
        isOpen: true,
        message: "Organización actualizada exitosamente",
        type: "success",
      })
      setNewOrganization({ name: "", slug: "", description: "", logo_url: "", order_index: 0, client_type: "organization", background_type: "color", background_value: "#1a1a1a", background_image_url: "" })
      setEditingOrganization(null)
      setIsOrganizationModalOpen(false)
      loadOrganizations()
    } catch (error) {
      setAlertModal({
        isOpen: true,
        message: error instanceof Error ? error.message : "Error al actualizar organización",
        type: "error",
      })
    }
  }

  const deleteOrganization = async (id: number) => {
    setConfirmDialog({
      isOpen: true,
      title: "Eliminar Organización",
      message: "¿Estás seguro de que deseas eliminar esta organización? Esta acción no se puede deshacer.",
      onConfirm: async () => {
        try {
          const response = await fetch(`/api/clubs/${id}`, {
            method: "DELETE",
          })
          const data = await response.json()

          if (!response.ok) {
            throw new Error(data.error || "Error al eliminar organización")
          }

          setAlertModal({
            isOpen: true,
            message: "Organización eliminada exitosamente",
            type: "success",
          })
          loadOrganizations()
        } catch (error) {
          setAlertModal({
            isOpen: true,
            message: error instanceof Error ? error.message : "Error al eliminar organización",
            type: "error",
          })
        }
      },
    })
  }

  const startEditOrganization = (org: any) => {
    setEditingOrganization(org.id)
    setNewOrganization({
      name: org.name,
      slug: org.slug || "",
      description: org.description || "",
      logo_url: org.logo_url || "",
      order_index: org.order_index || 0,
      client_type: org.client_type || "organization",
      background_type: org.background_type || "color",
      background_value: org.background_value || "#1a1a1a",
      background_image_url: org.background_image_url || "",
    })
    setIsOrganizationModalOpen(true)
  }

  const cancelEditOrganization = () => {
    setEditingOrganization(null)
    setNewOrganization({
      name: "",
      slug: "",
      description: "",
      logo_url: "",
      order_index: 0,
      client_type: "organization",
      background_type: "color",
      background_value: "#1a1a1a",
      background_image_url: "",
    })
    setIsOrganizationModalOpen(false)
  }

  const updateOrganizationOrder = async (orgId: number, direction: "up" | "down") => {
    const index = organizations.findIndex((o) => o.id === orgId)
    if (direction === "up" && index > 0) {
      const newOrder = organizations[index - 1].order_index
      await fetch(`/api/clubs/${orgId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_index: newOrder }),
      })
      await fetch(`/api/clubs/${organizations[index - 1].id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_index: organizations[index].order_index }),
      })
      loadOrganizations()
    } else if (direction === "down" && index < organizations.length - 1) {
      const newOrder = organizations[index + 1].order_index
      await fetch(`/api/clubs/${orgId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_index: newOrder }),
      })
      await fetch(`/api/clubs/${organizations[index + 1].id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_index: organizations[index].order_index }),
      })
      loadOrganizations()
    }
  }

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event

    if (!over || active.id === over.id) {
      return
    }

    const oldIndex = products.findIndex((p) => p.id === active.id)
    const newIndex = products.findIndex((p) => p.id === over.id)

    // Optimistically update the UI
    const newProducts = arrayMove(products, oldIndex, newIndex)
    setProducts(newProducts)

    // Update order_index for all affected products
    const productOrders = newProducts.map((product, index) => ({
      id: product.id,
      order_index: index,
    }))

    try {
      const response = await fetch("/api/products/reorder", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productOrders }),
      })

      if (!response.ok) {
        throw new Error("Error al reordenar productos")
      }

      setAlertModal({
        isOpen: true,
        message: "Productos reordenados exitosamente",
        type: "success",
      })
    } catch (error) {
      // Revert the optimistic update on error
      loadProducts()
      setAlertModal({
        isOpen: true,
        message: error instanceof Error ? error.message : "Error al reordenar productos",
        type: "error",
      })
    }
  }

  if (!mounted || !supabase || loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="text-gray-500">Cargando...</p>
      </div>
    )
  }

  if (!isLoggedIn) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Card className="w-full max-w-md p-8">
          <h1 className="text-3xl font-bold font-serif mb-6" style={{ color: "var(--gros-black)" }}>
            Panel Admin
          </h1>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault()
              handleLogin()
            }}
          >
            <div>
              <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
                Email
              </label>
              <Input
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value)
                  setLoginError("")
                }}
                placeholder="administrador@dominio.com"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
                Contraseña
              </label>
              <Input
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value)
                  setLoginError("")
                }}
                placeholder="Tu contraseña"
                aria-invalid={Boolean(loginError)}
                aria-describedby={loginError ? "login-error" : undefined}
                required
              />
            </div>
            {loginError && (
              <p id="login-error" role="alert" className="text-sm font-medium text-red-600">
                {loginError}
              </p>
            )}
            <Button
              type="submit"
              disabled={loading}
              className="w-full hover:opacity-90 font-bold"
              style={{ backgroundColor: "var(--gros-red)", color: "var(--gros-white)" }}
            >
              {loading ? "Cargando..." : "Ingresar"}
            </Button>
          </form>
        </Card>
      </div>
    )
  }

  return (
    <div className="min-h-screen" style={{ backgroundColor: "var(--gros-white)" }}>
      {/* Header */}
      <header className="text-white py-6 px-4 md:px-8" style={{ backgroundColor: "var(--gros-black)" }}>
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <h1 className="text-3xl font-bold font-serif">Panel de Administración</h1>
          <Button
            onClick={handleLogout}
            variant="outline"
            className="border-white text-white hover:bg-white/10 bg-transparent"
          >
            <LogOut className="mr-2 h-5 w-5" />
            Cerrar Sesión
          </Button>
        </div>
      </header>

      {/* Tabs */}
      <div className="bg-white border-b sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 md:px-8 flex gap-8">
          <button
            onClick={() => changeTab("orders")}
            className={`py-4 px-2 font-bold border-b-2 transition ${
              activeTab === "orders"
                ? "border-gros-red text-gros-red"
                : "border-transparent text-gray-600 hover:text-gros-red"
            }`}
            style={{
              borderBottomColor: activeTab === "orders" ? "var(--gros-red)" : "transparent",
              color: activeTab === "orders" ? "var(--gros-red)" : "#666666",
            }}
          >
            <ShoppingCart className="h-5 w-5 inline mr-2" />
            Pedidos
          </button>
          <button
            onClick={() => changeTab("products")}
            className={`py-4 px-2 font-bold border-b-2 transition`}
            style={{
              borderBottomColor: activeTab === "products" ? "var(--gros-red)" : "transparent",
              color: activeTab === "products" ? "var(--gros-red)" : "#666666",
            }}
          >
            <Package className="h-5 w-5 inline mr-2" />
            Productos
          </button>
          <button
            onClick={() => changeTab("categories")}
            className={`py-4 px-2 font-bold border-b-2 transition`}
            style={{
              borderBottomColor: activeTab === "categories" ? "var(--gros-red)" : "transparent",
              color: activeTab === "categories" ? "var(--gros-red)" : "#666666",
            }}
          >
            <Folder className="h-5 w-5 inline mr-2" />
            Categorías
          </button>
          <button
            onClick={() => changeTab("clubs")}
            className={`py-4 px-2 font-bold border-b-2 transition`}
            style={{
              borderBottomColor: activeTab === "clubs" ? "var(--gros-red)" : "transparent",
              color: activeTab === "clubs" ? "var(--gros-red)" : "#666666",
            }}
          >
            <Users className="h-5 w-5 inline mr-2" />
            Clubes
          </button>
          <button
            onClick={() => changeTab("organizations")}
            className={`py-4 px-2 font-bold border-b-2 transition`}
            style={{
              borderBottomColor: activeTab === "organizations" ? "var(--gros-red)" : "transparent",
              color: activeTab === "organizations" ? "var(--gros-red)" : "#666666",
            }}
          >
            <Users className="h-5 w-5 inline mr-2" />
            Organizaciones
          </button>
          <button
            onClick={() => changeTab("carousel")}
            className={`py-4 px-2 font-bold border-b-2 transition`}
            style={{
              borderBottomColor: activeTab === "carousel" ? "var(--gros-red)" : "transparent",
              color: activeTab === "carousel" ? "var(--gros-red)" : "#666666",
            }}
          >
            <ImageIcon className="h-5 w-5 inline mr-2" />
            Carrusel Hero
          </button>
        </div>
      </div>

      {/* Content */}
      <section className="py-8 px-4 md:px-8">
        <div className="max-w-7xl mx-auto">
          {activeTab === "orders" && (
            <div>
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-2xl font-bold" style={{ color: "var(--gros-black)" }}>
                  Gestión de Pedidos ({visibleOrders.length})
                </h2>
                <Button
                  onClick={exportOrdersToXLSX}
                  disabled={visibleOrders.length === 0}
                  variant="outline"
                  className="border-green-600 text-green-700 hover:bg-green-50 font-semibold"
                >
                  <FileSpreadsheet className="mr-2 h-4 w-4" />
                  Exportar Excel
                </Button>
              </div>

              {/* Status tabs */}
              <div className="flex gap-2 overflow-x-auto pb-2 mb-4" role="tablist" aria-label="Filtrar por estado">
                {[{ value: "all", tab: "Todos" }, ...ORDER_STATUS_OPTIONS].map((option) => {
                  const active = orderStatusFilter === option.value
                  const count =
                    option.value === "all" ? filteredOrders.length : orderStatusCounts[option.value] ?? 0
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setOrderStatusFilter(option.value)}
                      className={`shrink-0 px-4 py-2 rounded-full text-sm font-semibold border transition-colors ${
                        active ? "text-white border-transparent" : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
                      }`}
                      style={active ? { backgroundColor: "var(--gros-red)" } : undefined}
                    >
                      {option.tab}
                      <span className={`ml-2 text-xs ${active ? "text-white/80" : "text-gray-400"}`}>{count}</span>
                    </button>
                  )
                })}
              </div>

              {/* Search and club filter */}
              <div className="flex flex-col sm:flex-row gap-3 mb-3">
                <Input
                  type="search"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Buscar por cliente, email, teléfono o N° de pedido"
                  aria-label="Buscar pedidos"
                  className="sm:max-w-md"
                />
                <select
                  value={orderClubFilter}
                  onChange={(e) => setOrderClubFilter(e.target.value)}
                  aria-label="Filtrar por club"
                  className="h-9 px-3 border border-gray-300 rounded-md text-sm bg-white"
                >
                  <option value="all">Todos los clubes</option>
                  {hasOrdersWithoutClub && <option value="none">Sin club</option>}
                  {clubFilterOptions.map((club) => (
                    <option key={club.id} value={club.id}>
                      {club.name}
                    </option>
                  ))}
                </select>
              </div>

              {unpaidOrdersCount > 0 && (
                <label className="flex items-center gap-2 mb-4 text-sm text-gray-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showUnpaidOrders}
                    onChange={(e) => setShowUnpaidOrders(e.target.checked)}
                  />
                  Mostrar pedidos sin pago confirmado de Mercado Pago ({unpaidOrdersCount})
                </label>
              )}

              {visibleOrders.length === 0 && (
                <Card className="p-10 text-center text-gray-600">
                  <p className="font-semibold">
                    {orders.length === 0 ? "Todavía no hay pedidos." : "No hay pedidos que coincidan con los filtros."}
                  </p>
                  {hasActiveOrderFilters && (
                    <Button variant="outline" className="mt-4" onClick={clearOrderFilters}>
                      Limpiar filtros
                    </Button>
                  )}
                </Card>
              )}

              <div id="orders-list-top" className="space-y-4 scroll-mt-4">
                {pagedOrders.map((order) => {
                  const itemsSummary = orderItemsSummary(order.items)
                  const clubName = order.club_id ? clubNameById[String(order.club_id)] : null
                  return (
                  <Card key={order.id} className="p-6">
                    <div className="grid grid-cols-1 md:grid-cols-5 gap-4 items-center">
                      <div>
                        <p className="text-xs text-gray-500 font-bold">NÚMERO</p>
                        <p className="font-bold" style={{ color: "var(--gros-black)" }}>
                          {order.order_number}
                        </p>
                        <p className="text-xs text-gray-600">
                          {new Date(order.created_at).toLocaleString("es-AR", {
                            day: "2-digit",
                            month: "2-digit",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs text-gray-500 font-bold">CLIENTE</p>
                        <p className="font-bold" style={{ color: "var(--gros-black)" }}>
                          {order.customer_name}
                        </p>
                        <p className="text-xs text-gray-600 truncate">{order.customer_email}</p>
                        {clubName && <p className="text-xs text-gray-600 truncate">Club: {clubName}</p>}
                      </div>
                      <div>
                        <p className="text-xs text-gray-500 font-bold">TOTAL</p>
                        <p className="font-bold text-lg" style={{ color: "var(--gros-red)" }}>
                          {formatPrice(order.total_amount)}
                        </p>
                        {paymentBadge(order)}
                      </div>
                      <div>
                        <p className="text-xs text-gray-500 font-bold">ESTADO</p>
                        <select
                          value={order.status}
                          onChange={(e) => requestOrderStatusChange(order, e.target.value)}
                          aria-label={`Estado del pedido ${order.order_number}`}
                          className="px-3 py-1 border border-gray-300 rounded text-sm"
                        >
                          {ORDER_STATUS_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="text-right">
                        <Button
                          onClick={() => setSelectedOrder(order)}
                          className="hover:opacity-90"
                          style={{ backgroundColor: "var(--gros-red)", color: "var(--gros-white)" }}
                        >
                          Ver Detalle
                        </Button>
                      </div>
                    </div>
                    {itemsSummary && (
                      <p className="mt-4 pt-3 border-t text-sm text-gray-600 truncate" title={itemsSummary}>
                        {itemsSummary}
                      </p>
                    )}
                  </Card>
                  )
                })}
              </div>

              {/* Pagination */}
              {visibleOrders.length > ORDERS_PER_PAGE && (
                <nav
                  className="flex flex-col sm:flex-row items-center justify-between gap-3 mt-6"
                  aria-label="Paginación de pedidos"
                >
                  <p className="text-sm text-gray-600">
                    Mostrando {orderPageStart + 1}–{orderPageStart + pagedOrders.length} de {visibleOrders.length}
                  </p>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => goToOrderPage(currentOrderPage - 1)}
                      disabled={currentOrderPage === 1}
                    >
                      Anterior
                    </Button>
                    {paginationItems(currentOrderPage, orderTotalPages).map((item, i) =>
                      item === "…" ? (
                        <span key={`gap-${i}`} className="px-2 text-gray-400">
                          …
                        </span>
                      ) : (
                        <button
                          key={item}
                          type="button"
                          onClick={() => goToOrderPage(item)}
                          aria-current={item === currentOrderPage ? "page" : undefined}
                          className={`min-w-8 h-8 px-2 rounded-md text-sm font-semibold border ${
                            item === currentOrderPage
                              ? "text-white border-transparent"
                              : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
                          }`}
                          style={item === currentOrderPage ? { backgroundColor: "var(--gros-red)" } : undefined}
                        >
                          {item}
                        </button>
                      ),
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => goToOrderPage(currentOrderPage + 1)}
                      disabled={currentOrderPage === orderTotalPages}
                    >
                      Siguiente
                    </Button>
                  </div>
                </nav>
              )}

              {/* Order Detail Modal */}
              {selectedOrder && (
                <Modal
                  isOpen={!!selectedOrder}
                  onClose={() => setSelectedOrder(null)}
                  title={`Pedido ${selectedOrder.order_number}`}
                  size="lg"
                >
                  <div className="space-y-6">
                    {/* Date */}
                    <p className="text-sm text-gray-500">
                      {new Date(selectedOrder.created_at).toLocaleString("es-AR", {
                        dateStyle: "long",
                        timeStyle: "short",
                      })}
                    </p>

                    {/* Customer info */}
                    <div>
                      <h3 className="font-bold text-sm uppercase text-gray-500 mb-2">Cliente</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-sm">
                        <p><span className="font-semibold">Nombre:</span> {selectedOrder.customer_name}</p>
                        <p><span className="font-semibold">Email:</span> {selectedOrder.customer_email}</p>
                        {selectedOrder.customer_phone && (
                          <p><span className="font-semibold">Teléfono:</span> {selectedOrder.customer_phone}</p>
                        )}
                        {selectedOrder.customer_province && (
                          <p><span className="font-semibold">Provincia:</span> {selectedOrder.customer_province}</p>
                        )}
                        {selectedOrder.customer_locality && (
                          <p><span className="font-semibold">Localidad:</span> {selectedOrder.customer_locality}</p>
                        )}
                        {selectedOrder.customer_cp && (
                          <p><span className="font-semibold">Código Postal:</span> {selectedOrder.customer_cp}</p>
                        )}
                        {selectedOrder.customer_address && (
                          <p className="sm:col-span-2"><span className="font-semibold">Dirección:</span> {selectedOrder.customer_address}</p>
                        )}
                      </div>
                    </div>

                    {/* Delivery */}
                    <div>
                      <h3 className="font-bold text-sm uppercase text-gray-500 mb-2">Entrega</h3>
                      <p className="text-sm">
                        {selectedOrder.delivery_method === "club"
                          ? "Retiro en club"
                          : selectedOrder.delivery_method === "correo"
                          ? "Envío por correo"
                          : selectedOrder.delivery_method}
                      </p>
                    </div>

                    {/* Order Status */}
                    <div>
                      <h3 className="font-bold text-sm uppercase text-gray-500 mb-2">Estado del Pedido</h3>
                      <select
                        value={selectedOrder.status}
                        onChange={(e) => requestOrderStatusChange(selectedOrder, e.target.value)}
                        aria-label="Estado del pedido"
                        className="px-3 py-1 border border-gray-300 rounded text-sm"
                      >
                        {ORDER_STATUS_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Payment */}
                    <div>
                      <h3 className="font-bold text-sm uppercase text-gray-500 mb-2">Pago</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-sm">
                        <p><span className="font-semibold">Método:</span> {selectedOrder.payment_method}</p>
                        <p><span className="font-semibold">Estado del pago:</span> {paymentBadge(selectedOrder) ?? "-"}</p>
                        {selectedOrder.transaction_amount != null && (
                          <p><span className="font-semibold">Monto transacción:</span> {formatPrice(selectedOrder.transaction_amount)}</p>
                        )}
                        {selectedOrder.payment_status_detail && (
                          <p><span className="font-semibold">Detalle:</span> {selectedOrder.payment_status_detail}</p>
                        )}
                      </div>
                    </div>

                    {/* Items */}
                    {selectedOrder.items && Array.isArray(selectedOrder.items) && selectedOrder.items.length > 0 && (
                      <div>
                        <h3 className="font-bold text-sm uppercase text-gray-500 mb-2">Productos</h3>
                        <div className="space-y-3">
                          {selectedOrder.items.map((item: any, idx: number) => (
                            <div key={idx} className="border border-gray-200 rounded p-3 text-sm">
                              <p className="font-semibold">{item.product_name || item.name || `Producto ${idx + 1}`}</p>
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1 mt-1 text-gray-600">
                                {item.quantity && <p>Cantidad: {item.quantity}</p>}
                                {item.size && <p>Talle: {item.size}</p>}
                                {item.color && <p>Color: {item.color}</p>}
                                {item.fabric && <p>Tela: {item.fabric}</p>}
                                {(item.unit_price ?? item.price) != null && <p>Precio unitario: {formatPrice(item.unit_price ?? item.price)}</p>}
                                {(item.personalization_name || item.personalizationName) && (
                                  <p className="col-span-2 font-semibold text-red-600">
                                    Nombre: {item.personalization_name || item.personalizationName}
                                  </p>
                                )}
                                {(item.personalization_number || item.personalizationNumber) && (
                                  <p className="col-span-2 font-semibold text-red-600">
                                    Número: {item.personalization_number || item.personalizationNumber}
                                  </p>
                                )}
                                {(item.customization_text || item.customText) && (
                                  <p className="col-span-2 font-semibold text-red-600">
                                    Personalización: {item.customization_text || item.customText}
                                  </p>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Total */}
                    <div className="flex justify-end border-t pt-4">
                      <p className="text-lg font-bold" style={{ color: "var(--gros-red)" }}>
                        Total: {formatPrice(selectedOrder.total_amount)}
                      </p>
                    </div>

                    {/* Notes */}
                    {selectedOrder.notes && (
                      <div>
                        <h3 className="font-bold text-sm uppercase text-gray-500 mb-2">Notas</h3>
                        <p className="text-sm text-gray-700 whitespace-pre-wrap">{selectedOrder.notes}</p>
                      </div>
                    )}

                    {/* PDF Download */}
                    <div className="flex justify-end border-t pt-4">
                      <Button
                        onClick={() => downloadOrderPDF(selectedOrder)}
                        variant="outline"
                        className="border-gray-400 text-gray-700 hover:bg-gray-100 font-semibold"
                      >
                        <FileDown className="mr-2 h-4 w-4" />
                        Descargar PDF
                      </Button>
                    </div>
                  </div>
                </Modal>
              )}
            </div>
          )}

          {activeTab === "products" && (
            <div>
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-2xl font-bold" style={{ color: "var(--gros-black)" }}>
                  Productos ({products.length})
                </h2>
                <Button
                  onClick={() => setIsProductModalOpen(true)}
                  className="hover:opacity-90 font-bold"
                  style={{ backgroundColor: "var(--gros-red)", color: "var(--gros-white)" }}
                >
                  <Plus className="mr-2 h-5 w-5" />
                  Nuevo Producto
                </Button>
              </div>

              {products.length === 0 ? (
                <Card className="p-8 text-center">
                  <p className="text-gray-500">No hay productos registrados</p>
                </Card>
              ) : (
                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                  <SortableContext items={products.map((p) => p.id)} strategy={verticalListSortingStrategy}>
                    <div className="space-y-4">
                      {products.map((product) => (
                        <SortableProductCard
                          key={product.id}
                          product={product}
                          onEdit={startEditProduct}
                          onDelete={deleteProduct}
                          onToggleActive={toggleProductActive}
                        />
                      ))}
                    </div>
                  </SortableContext>
                </DndContext>
              )}
            </div>
          )}

          {activeTab === "categories" && (
            <div>
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-2xl font-bold" style={{ color: "var(--gros-black)" }}>
                  Categorías ({categories.length})
                </h2>
                <Button
                  onClick={() => setIsCategoryModalOpen(true)}
                  className="hover:opacity-90 font-bold"
                  style={{ backgroundColor: "var(--gros-red)", color: "var(--gros-white)" }}
                >
                  <Plus className="mr-2 h-5 w-5" />
                  Nueva Categoría
                </Button>
              </div>

              <div className="space-y-4">
                {categories.map((category, idx) => (
                    <Card key={category.id} className="p-6">
                      <div className="grid grid-cols-1 md:grid-cols-5 gap-4 items-center">
                        <div>
                          <p className="text-xs text-gray-500 font-bold">NOMBRE</p>
                          <p className="font-bold" style={{ color: "var(--gros-black)" }}>
                            {category.name}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500 font-bold">DESCRIPCIÓN</p>
                          <p className="text-sm" style={{ color: "var(--gros-black)" }}>
                            {category.description || "-"}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500 font-bold">ORDEN</p>
                          <p className="font-bold" style={{ color: "var(--gros-red)" }}>
                            {category.order_index}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500 font-bold">ESTADO</p>
                          <p className="font-bold text-green-600">{category.active ? "Activa" : "Inactiva"}</p>
                        </div>
                        <div className="flex gap-2 flex-wrap">
                          <div className="flex gap-1">
                            <Button
                              size="sm"
                              onClick={() => updateCategoryOrder(category.id, "up")}
                              disabled={idx === 0}
                              className="hover:opacity-90"
                              style={{ backgroundColor: "var(--gros-red)", color: "var(--gros-white)" }}
                            >
                              ↑
                            </Button>
                            <Button
                              size="sm"
                              onClick={() => updateCategoryOrder(category.id, "down")}
                              disabled={idx === categories.length - 1}
                              className="hover:opacity-90"
                              style={{ backgroundColor: "var(--gros-red)", color: "var(--gros-white)" }}
                            >
                              ↓
                            </Button>
                          </div>
                          <Button
                            size="sm"
                            onClick={() => startEditCategory(category)}
                            variant="outline"
                            className="border-gros-red text-gros-red hover:bg-gros-red/10 bg-transparent"
                            style={{ borderColor: "var(--gros-red)", color: "var(--gros-red)" }}
                          >
                            Editar
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => deleteCategory(category.id)}
                            variant="outline"
                            className="border-red-500 text-red-500 hover:bg-red-50"
                          >
                            Eliminar
                          </Button>
                        </div>
                      </div>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {activeTab === "clubs" && (
            <div>
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-2xl font-bold" style={{ color: "var(--gros-black)" }}>
                  Clubes ({clubs.length})
                </h2>
                <Button
                  onClick={() => setIsClubModalOpen(true)}
                  className="hover:opacity-90 font-bold"
                  style={{ backgroundColor: "var(--gros-red)", color: "var(--gros-white)" }}
                >
                  <Plus className="mr-2 h-5 w-5" />
                  Nuevo Club
                </Button>
              </div>

              <div className="space-y-4">
                {clubs.map((club, idx) => (
                    <Card key={club.id} className="p-6">
                      <div className="grid grid-cols-1 md:grid-cols-5 gap-4 items-center">
                        <div>
                          <p className="text-xs text-gray-500 font-bold">NOMBRE</p>
                          <p className="font-bold" style={{ color: "var(--gros-black)" }}>
                            {club.name}
                          </p>
                          <p className="text-xs text-gray-500">/{club.slug}</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500 font-bold">DESCRIPCIÓN</p>
                          <p className="text-sm" style={{ color: "var(--gros-black)" }}>
                            {club.description || "-"}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500 font-bold">ORDEN</p>
                          <p className="font-bold" style={{ color: "var(--gros-red)" }}>
                            {club.order_index}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500 font-bold">ESTADO</p>
                          <p className="font-bold text-green-600">{club.active ? "Activo" : "Inactivo"}</p>
                        </div>
                        <div className="flex gap-2 flex-wrap">
                          <div className="flex gap-1">
                            <Button
                              size="sm"
                              onClick={() => updateClubOrder(club.id, "up")}
                              disabled={idx === 0}
                              className="hover:opacity-90"
                              style={{ backgroundColor: "var(--gros-red)", color: "var(--gros-white)" }}
                            >
                              ↑
                            </Button>
                            <Button
                              size="sm"
                              onClick={() => updateClubOrder(club.id, "down")}
                              disabled={idx === clubs.length - 1}
                              className="hover:opacity-90"
                              style={{ backgroundColor: "var(--gros-red)", color: "var(--gros-white)" }}
                            >
                              ↓
                            </Button>
                          </div>
                          <Button
                            size="sm"
                            onClick={() => {
                              setClubProducts([])
                              setSelectedClubForProducts(club.id)
                              loadClubProducts(club.id)
                            }}
                            variant="outline"
                            className="border-blue-500 text-blue-600 hover:bg-blue-50"
                          >
                            Productos
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => startEditClub(club)}
                            variant="outline"
                            className="border-gros-red text-gros-red hover:bg-gros-red/10 bg-transparent"
                            style={{ borderColor: "var(--gros-red)", color: "var(--gros-red)" }}
                          >
                            Editar
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => deleteClub(club.id)}
                            variant="outline"
                            className="border-red-500 text-red-500 hover:bg-red-50"
                          >
                            Eliminar
                          </Button>
                        </div>
                      </div>
                  </Card>
                ))}
              </div>

              <Modal
                isOpen={selectedClubForProducts !== null}
                onClose={closeClubProducts}
                title={`Productos de ${clubs.find((c) => c.id === selectedClubForProducts)?.name ?? ""}`}
                size="xl"
              >
                <div className="space-y-6">
                  <div>
                    <h3 className="font-bold mb-1" style={{ color: "var(--gros-black)" }}>
                      Orden en la página del club ({clubProducts.length})
                    </h3>
                    <p className="text-sm text-gray-600 mb-3">
                      Usá las flechas para cambiar el orden en que se muestran los productos.
                    </p>
                    {clubProducts.length === 0 ? (
                      <p className="text-sm text-gray-500 border rounded p-4">
                        Este club todavía no tiene productos. Seleccionalos abajo.
                      </p>
                    ) : (
                      <ol className="border rounded divide-y">
                        {clubProducts.map((productId, index) => {
                          const product = products.find((p) => p.id === productId)
                          return (
                            <li key={productId} className="flex items-center gap-3 px-3 py-2">
                              <span className="w-6 text-right text-sm font-bold" style={{ color: "var(--gros-red)" }}>
                                {index + 1}
                              </span>
                              <div className="flex-1 min-w-0">
                                <p className="font-bold text-sm truncate" style={{ color: "var(--gros-black)" }}>
                                  {product?.name ?? `Producto #${productId}`}
                                </p>
                                {product?.category && <p className="text-xs text-gray-500">{product.category}</p>}
                              </div>
                              <div className="flex gap-1">
                                <Button
                                  size="sm"
                                  onClick={() => moveClubProduct(index, "up")}
                                  disabled={index === 0}
                                  aria-label="Subir"
                                  className="hover:opacity-90"
                                  style={{ backgroundColor: "var(--gros-red)", color: "var(--gros-white)" }}
                                >
                                  ↑
                                </Button>
                                <Button
                                  size="sm"
                                  onClick={() => moveClubProduct(index, "down")}
                                  disabled={index === clubProducts.length - 1}
                                  aria-label="Bajar"
                                  className="hover:opacity-90"
                                  style={{ backgroundColor: "var(--gros-red)", color: "var(--gros-white)" }}
                                >
                                  ↓
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => toggleProductInClub(productId)}
                                  className="border-red-500 text-red-500 hover:bg-red-50"
                                >
                                  Quitar
                                </Button>
                              </div>
                            </li>
                          )
                        })}
                      </ol>
                    )}
                  </div>

                  <div>
                    <h3 className="font-bold mb-1" style={{ color: "var(--gros-black)" }}>
                      Asignar productos
                    </h3>
                    <p className="text-sm text-gray-600 mb-3">
                      Seleccioná los productos que pertenecen a este club. Los nuevos se agregan al final de la lista.
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-h-96 overflow-y-auto border rounded p-4">
                      {products.map((product) => (
                        <label
                          key={product.id}
                          className="flex items-start gap-3 p-3 border rounded cursor-pointer hover:bg-gray-50"
                        >
                          <input
                            type="checkbox"
                            checked={clubProducts.includes(product.id)}
                            onChange={() => toggleProductInClub(product.id)}
                            className="mt-1 w-4 h-4"
                          />
                          <div className="flex-1">
                            <p className="font-bold text-sm" style={{ color: "var(--gros-black)" }}>
                              {product.name}
                            </p>
                            <p className="text-xs text-gray-500">{product.category}</p>
                            <p className="text-xs font-bold" style={{ color: "var(--gros-red)" }}>
                              ${product.price}
                            </p>
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <Button
                      onClick={saveClubProducts}
                      className="hover:opacity-90 font-bold"
                      style={{ backgroundColor: "var(--gros-red)", color: "var(--gros-white)" }}
                    >
                      Guardar Productos
                    </Button>
                    <Button
                      onClick={closeClubProducts}
                      variant="outline"
                      className="border-gray-300 text-gray-700 hover:bg-gray-50"
                    >
                      Cancelar
                    </Button>
                  </div>
                </div>
              </Modal>
            </div>
          )}

          {activeTab === "organizations" && (
            <div>
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-2xl font-bold" style={{ color: "var(--gros-black)" }}>
                  Organizaciones ({organizations.length})
                </h2>
                <Button
                  onClick={() => setIsOrganizationModalOpen(true)}
                  className="hover:opacity-90 font-bold"
                  style={{ backgroundColor: "var(--gros-red)", color: "var(--gros-white)" }}
                >
                  <Plus className="mr-2 h-5 w-5" />
                  Nueva Organización
                </Button>
              </div>

              <div className="space-y-4">
                {organizations.map((org, idx) => (
                    <Card key={org.id} className="p-6">
                      <div className="grid grid-cols-1 md:grid-cols-5 gap-4 items-center">
                        <div>
                          <p className="text-xs text-gray-500 font-bold">NOMBRE</p>
                          <p className="font-bold" style={{ color: "var(--gros-black)" }}>
                            {org.name}
                          </p>
                          <p className="text-xs text-gray-500">/{org.slug}</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500 font-bold">DESCRIPCIÓN</p>
                          <p className="text-sm" style={{ color: "var(--gros-black)" }}>
                            {org.description || "-"}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500 font-bold">ORDEN</p>
                          <p className="font-bold" style={{ color: "var(--gros-red)" }}>
                            {org.order_index}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500 font-bold">ESTADO</p>
                          <p className="font-bold text-green-600">{org.active ? "Activo" : "Inactivo"}</p>
                        </div>
                        <div className="flex gap-2 flex-wrap">
                          <div className="flex gap-1">
                            <Button
                              size="sm"
                              onClick={() => updateOrganizationOrder(org.id, "up")}
                              disabled={idx === 0}
                              className="hover:opacity-90"
                              style={{ backgroundColor: "var(--gros-red)", color: "var(--gros-white)" }}
                            >
                              ↑
                            </Button>
                            <Button
                              size="sm"
                              onClick={() => updateOrganizationOrder(org.id, "down")}
                              disabled={idx === organizations.length - 1}
                              className="hover:opacity-90"
                              style={{ backgroundColor: "var(--gros-red)", color: "var(--gros-white)" }}
                            >
                              ↓
                            </Button>
                          </div>
                          <Button
                            size="sm"
                            onClick={() => startEditOrganization(org)}
                            className="hover:opacity-90"
                            style={{ backgroundColor: "var(--gros-red)", color: "var(--gros-white)" }}
                          >
                            Editar
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => deleteOrganization(org.id)}
                            variant="outline"
                            className="border-red-500 text-red-500 hover:bg-red-50"
                          >
                            Eliminar
                          </Button>
                        </div>
                      </div>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {activeTab === "carousel" && (
            <div>
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-2xl font-bold" style={{ color: "var(--gros-black)" }}>
                  Imágenes del Carrusel ({carouselImages.length})
                </h2>
                <Button
                  onClick={() => setIsCarouselModalOpen(true)}
                  className="hover:opacity-90 font-bold"
                  style={{ backgroundColor: "var(--gros-red)", color: "var(--gros-white)" }}
                >
                  <Plus className="mr-2 h-5 w-5" />
                  Nueva Imagen
                </Button>
              </div>

              <div className="space-y-4">
                {carouselImages.map((image, idx) => (
                  <Card key={image.id} className="p-6">
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-center">
                      <div>
                        <p className="text-xs text-gray-500 font-bold">TÍTULO</p>
                        <p className="font-bold" style={{ color: "var(--gros-black)" }}>
                          {image.title}
                        </p>
                        {image.description && <p className="text-sm text-gray-600 mt-1">{image.description}</p>}
                        {image.cta_text && (
                          <p className="text-xs text-gray-500 mt-1">
                            CTA: {image.cta_text} → {image.cta_link}
                          </p>
                        )}
                      </div>
                      <div className="md:col-span-1">
                        <img
                          src={image.image_url || "/placeholder.svg"}
                          alt={image.title}
                          className="w-full h-32 object-cover rounded"
                        />
                      </div>
                      <div>
                        <p className="text-xs text-gray-500 font-bold">ORDEN</p>
                        <p className="font-bold" style={{ color: "var(--gros-red)" }}>
                          {image.order_index}
                        </p>
                      </div>
                      <div className="flex gap-2 flex-wrap">
                        <div className="flex gap-1">
                          <Button
                            size="sm"
                            onClick={() => updateCarouselOrder(image.id, "up")}
                            disabled={idx === 0}
                            className="hover:opacity-90"
                            style={{ backgroundColor: "var(--gros-red)", color: "var(--gros-white)" }}
                          >
                            ↑
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => updateCarouselOrder(image.id, "down")}
                            disabled={idx === carouselImages.length - 1}
                            className="hover:opacity-90"
                            style={{ backgroundColor: "var(--gros-red)", color: "var(--gros-white)" }}
                          >
                            ↓
                          </Button>
                        </div>
                        <Button
                          size="sm"
                          onClick={() => startEditCarouselImage(image)}
                          variant="outline"
                          className="border-gros-red text-gros-red hover:bg-gros-red/10 bg-transparent"
                          style={{ borderColor: "var(--gros-red)", color: "var(--gros-red)" }}
                        >
                          Editar
                        </Button>
                        <Button
                          onClick={() => deleteCarouselImage(image.id)}
                          variant="outline"
                          size="sm"
                          className="border-red-500 text-red-500 hover:bg-red-50"
                        >
                          Eliminar
                        </Button>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Product Modal */}
      <Modal
        isOpen={isProductModalOpen}
        onClose={cancelEditProduct}
        title={editingProduct ? "Editar Producto" : "Nuevo Producto"}
        size="xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
                Nombre *
              </label>
              <Input
                value={newProduct.name}
                onChange={(e) => setNewProduct({ ...newProduct, name: e.target.value })}
                placeholder="Nombre del producto"
              />
            </div>
            <div>
              <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
                Categoría *
              </label>
              <select
                value={newProduct.category}
                onChange={(e) =>
                  setNewProduct({
                    ...newProduct,
                    category: e.target.value,
                  })
                }
                className="w-full px-3 py-2 border border-gray-300 rounded"
              >
                <option value="">Selecciona categoría</option>
                {categories
                  .filter((cat) => cat.active)
                  .map((category) => (
                    <option key={category.id} value={category.name}>
                      {category.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
                Precio {!newProduct.price_on_request && "*"}
              </label>
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="price_on_request"
                    checked={newProduct.price_on_request}
                    onChange={(e) =>
                      setNewProduct({
                        ...newProduct,
                        price_on_request: e.target.checked,
                        price: e.target.checked ? 0 : newProduct.price,
                      })
                    }
                    className="w-4 h-4"
                  />
                  <label htmlFor="price_on_request" className="text-sm font-medium">
                    Solicitar cotización (sin precio)
                  </label>
                </div>
                {!newProduct.price_on_request && (
                  <Input
                    type="number"
                    value={newProduct.price}
                    onChange={(e) =>
                      setNewProduct({
                        ...newProduct,
                        price: Number.parseFloat(e.target.value),
                      })
                    }
                    placeholder="0.00"
                  />
                )}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
                Descripción
              </label>
              <textarea
                value={newProduct.description}
                onChange={(e) => setNewProduct({ ...newProduct, description: e.target.value })}
                placeholder="Descripción del producto"
                className="w-full px-3 py-2 border border-gray-300 rounded min-h-[80px]"
              />
            </div>
            <div>
              <ImagePositionEditor
                label="Imágenes del Producto"
                value={newProduct.images}
                positions={newProduct.image_positions}
                onChange={(urls, positions) =>
                  setNewProduct({
                    ...newProduct,
                    images: urls,
                    image_positions: positions,
                    image_url: urls[0] || ""
                  })
                }
                maxImages={5}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4">
            <div>
              <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
                Talles (separados por coma)
              </label>
              <Input
                value={sizesInput}
                onChange={(e) => setSizesInput(e.target.value)}
                onBlur={(e) => {
                  const value = e.target.value.trim()
                  const sizes = value ? value.split(",").map((s) => s.trim()).filter((s) => s) : []
                  setNewProduct({
                    ...newProduct,
                    sizes,
                  })
                }}
                placeholder="S, M, L, XL"
              />
              <p className="text-xs text-gray-500 mt-1">
                {Array.isArray(newProduct.sizes) && newProduct.sizes.length > 0
                  ? `${newProduct.sizes.length} talle(s): ${newProduct.sizes.join(", ")}`
                  : "Escribe los talles y presiona Tab o haz clic fuera"}
              </p>
            </div>
            <div>
              <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
                Tipos de Tela {!newProduct.price_on_request && "y Precios"}
              </label>
              <div className="space-y-2">
                {fabricEntries.map((entry, index) => (
                  <div key={index} className="flex gap-2 items-center">
                    <Input
                      value={entry.name || ""}
                      onChange={(e) => {
                        const newEntries = [...fabricEntries]
                        newEntries[index].name = e.target.value
                        setFabricEntries(newEntries)
                      }}
                      onBlur={() => {
                        const fabricsObj: Record<string, number> = {}
                        fabricEntries.forEach((entry) => {
                          if (entry.name.trim()) {
                            fabricsObj[entry.name.trim()] = newProduct.price_on_request ? 0 : (Number.parseFloat(entry.price) || 0)
                          }
                        })
                        setNewProduct({ ...newProduct, fabrics: fabricsObj })
                      }}
                      placeholder="Nombre (ej: Algodón)"
                      className="flex-1"
                    />
                    {!newProduct.price_on_request && (
                      <Input
                        type="number"
                        value={entry.price || ""}
                        onChange={(e) => {
                          const newEntries = [...fabricEntries]
                          newEntries[index].price = e.target.value
                          setFabricEntries(newEntries)
                        }}
                        onBlur={() => {
                          const fabricsObj: Record<string, number> = {}
                          fabricEntries.forEach((entry) => {
                            if (entry.name.trim() && entry.price.trim()) {
                              fabricsObj[entry.name.trim()] = Number.parseFloat(entry.price) || 0
                            }
                          })
                          setNewProduct({ ...newProduct, fabrics: fabricsObj })
                        }}
                        placeholder="Precio"
                        className="w-32"
                      />
                    )}
                    {fabricEntries.length > 1 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          const newEntries = fabricEntries.filter((_, i) => i !== index)
                          setFabricEntries(newEntries)
                          const fabricsObj: Record<string, number> = {}
                          newEntries.forEach((entry) => {
                            if (entry.name.trim() && entry.price.trim()) {
                              fabricsObj[entry.name.trim()] = Number.parseFloat(entry.price) || 0
                            }
                          })
                          setNewProduct({ ...newProduct, fabrics: fabricsObj })
                        }}
                        className="border-red-500 text-red-500 hover:bg-red-50"
                      >
                        ✕
                      </Button>
                    )}
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setFabricEntries([...fabricEntries, { name: "", price: "" }])}
                  className="w-full"
                >
                  + Agregar Tipo de Tela
                </Button>
              </div>
              <p className="text-xs text-gray-500 mt-1">
                {Object.keys(newProduct.fabrics).length > 0
                  ? `${Object.keys(newProduct.fabrics).length} tipo(s) de tela configurado(s)`
                  : "Agrega tipos de tela con sus respectivos precios"}
              </p>
            </div>
          </div>
          {!newProduct.price_on_request && (
            <div className="rounded border border-gray-200 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="discount_enabled"
                  checked={newProduct.discount_enabled}
                  onChange={(e) =>
                    setNewProduct({
                      ...newProduct,
                      discount_enabled: e.target.checked,
                      discount_percent: e.target.checked ? newProduct.discount_percent : 0,
                      discount_ends_at: e.target.checked ? newProduct.discount_ends_at : "",
                    })
                  }
                  className="w-4 h-4"
                />
                <label htmlFor="discount_enabled" className="text-sm font-bold" style={{ color: "var(--gros-black)" }}>
                  Producto en oferta (opcional)
                </label>
              </div>
              {newProduct.discount_enabled && (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="discount_percent" className="block text-sm font-medium mb-1">
                        Descuento (%)
                      </label>
                      <Input
                        id="discount_percent"
                        type="number"
                        min={1}
                        max={90}
                        value={newProduct.discount_percent || ""}
                        onChange={(e) =>
                          setNewProduct({
                            ...newProduct,
                            discount_percent: Math.min(90, Math.max(0, Number.parseFloat(e.target.value) || 0)),
                          })
                        }
                        placeholder="Ej: 20"
                      />
                    </div>
                    <div>
                      <label htmlFor="discount_ends_at" className="block text-sm font-medium mb-1">
                        Válido hasta (opcional)
                      </label>
                      <Input
                        id="discount_ends_at"
                        type="date"
                        value={newProduct.discount_ends_at}
                        onChange={(e) => setNewProduct({ ...newProduct, discount_ends_at: e.target.value })}
                      />
                    </div>
                  </div>
                  <p className="text-xs text-gray-500">
                    En la tienda se muestra el precio original tachado y al lado el precio con descuento.
                    {newProduct.discount_ends_at
                      ? " La oferta termina sola al final del día elegido."
                      : " Sin fecha, la oferta sigue hasta que la desactives."}
                  </p>
                  {newProduct.discount_percent > 0 && (newProduct.price > 0 || Object.keys(newProduct.fabrics).length > 0) && (
                    <div className="text-sm space-y-1">
                      {Object.keys(newProduct.fabrics).length > 0
                        ? Object.entries(newProduct.fabrics).map(([fabric, fabricPrice]) => {
                            const base = Number(fabricPrice) > 0 ? Number(fabricPrice) : newProduct.price
                            return base > 0 ? (
                              <p key={fabric}>
                                {fabric}: <s className="text-gray-400">${base}</s>{" "}
                                <strong style={{ color: "var(--gros-red)" }}>
                                  ${applyDiscount(base, newProduct.discount_percent)}
                                </strong>
                              </p>
                            ) : null
                          })
                        : (
                          <p>
                            Precio: <s className="text-gray-400">${newProduct.price}</s>{" "}
                            <strong style={{ color: "var(--gros-red)" }}>
                              ${applyDiscount(newProduct.price, newProduct.discount_percent)}
                            </strong>
                          </p>
                        )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
          <div className="grid grid-cols-1 gap-4">
            <div>
              <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
                Clubes (Opcional)
              </label>
              <div className="border rounded p-3 max-h-48 overflow-y-auto space-y-2">
                {clubs.length === 0 ? (
                  <p className="text-sm text-gray-500">No hay clubes disponibles</p>
                ) : (
                  clubs.map((club) => (
                    <label key={club.id} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newProduct.club_ids.includes(club.id)}
                        onChange={(e) => {
                          const clubIds = e.target.checked
                            ? [...newProduct.club_ids, club.id]
                            : newProduct.club_ids.filter((id) => id !== club.id)
                          setNewProduct({ ...newProduct, club_ids: clubIds })
                        }}
                        className="w-4 h-4"
                      />
                      <span className="text-sm">{club.name}</span>
                    </label>
                  ))
                )}
              </div>
              <p className="text-xs text-gray-500 mt-1">
                {newProduct.club_ids.length > 0
                  ? `${newProduct.club_ids.length} club(es) seleccionado(s)`
                  : "Selecciona los clubes donde este producto estará disponible"}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
                Tiempo de Entrega
              </label>
              <Input
                value={newProduct.lead_time}
                onChange={(e) => setNewProduct({ ...newProduct, lead_time: e.target.value })}
                placeholder="7-10 días"
              />
            </div>
          </div>
          <div className="flex flex-col gap-4">
            <div>
              <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
                Campos de Personalización
              </label>
              <div className="space-y-2">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={newProduct.name_field_enabled}
                    onChange={(e) => setNewProduct({ ...newProduct, name_field_enabled: e.target.checked })}
                    className="w-4 h-4"
                  />
                  <span className="text-sm" style={{ color: "var(--gros-black)" }}>
                    Solicitar NOMBRE (ej: nombre a estampar en la prenda)
                  </span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={newProduct.number_field_enabled}
                    onChange={(e) => setNewProduct({ ...newProduct, number_field_enabled: e.target.checked })}
                    className="w-4 h-4"
                  />
                  <span className="text-sm" style={{ color: "var(--gros-black)" }}>
                    Solicitar NÚMERO (ej: número a estampar en la prenda)
                  </span>
                </label>
              </div>
            </div>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={newProduct.active}
                onChange={(e) => setNewProduct({ ...newProduct, active: e.target.checked })}
                className="w-4 h-4"
              />
              <span className="text-sm font-bold" style={{ color: "var(--gros-black)" }}>
                Producto Activo
              </span>
            </label>
          </div>
          <div className="flex gap-2 pt-4">
            <Button
              onClick={editingProduct ? () => updateProduct(editingProduct) : addProduct}
              className="hover:opacity-90 font-bold"
              style={{ backgroundColor: "var(--gros-red)", color: "var(--gros-white)" }}
            >
              {editingProduct ? "Actualizar Producto" : "Crear Producto"}
            </Button>
            <Button onClick={cancelEditProduct} variant="outline" className="font-bold">
              Cancelar
            </Button>
          </div>
        </div>
      </Modal>

      {/* Category Modal */}
      <Modal
        isOpen={isCategoryModalOpen}
        onClose={cancelEditCategory}
        title={editingCategory ? "Editar Categoría" : "Nueva Categoría"}
        size="md"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
                Nombre *
              </label>
              <Input
                value={newCategory.name}
                onChange={(e) => setNewCategory({ ...newCategory, name: e.target.value })}
                placeholder="Nombre de la categoría"
              />
            </div>
            <div>
              <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
                Orden
              </label>
              <Input
                type="number"
                value={newCategory.order_index}
                onChange={(e) =>
                  setNewCategory({
                    ...newCategory,
                    order_index: Number.parseInt(e.target.value),
                  })
                }
                placeholder="0"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
              Descripción (Opcional)
            </label>
            <Input
              value={newCategory.description}
              onChange={(e) => setNewCategory({ ...newCategory, description: e.target.value })}
              placeholder="Descripción de la categoría"
            />
          </div>
          <div>
            <ImageUpload
              label="Imagen de la Categoría (Opcional)"
              value={newCategory.image_url}
              onChange={(url) => setNewCategory({ ...newCategory, image_url: url })}
              onRemove={() => setNewCategory({ ...newCategory, image_url: "" })}
            />
          </div>
          <div className="flex gap-2 pt-4">
            <Button
              onClick={editingCategory ? () => updateCategory(editingCategory) : addCategory}
              className="hover:opacity-90 font-bold"
              style={{ backgroundColor: "var(--gros-red)", color: "var(--gros-white)" }}
            >
              {editingCategory ? "Actualizar Categoría" : "Crear Categoría"}
            </Button>
            <Button onClick={cancelEditCategory} variant="outline" className="font-bold">
              Cancelar
            </Button>
          </div>
        </div>
      </Modal>

      {/* Club Modal */}
      <Modal
        isOpen={isClubModalOpen}
        onClose={cancelEditClub}
        title={editingClub ? "Editar Club" : "Nuevo Club"}
        size="md"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
                Nombre *
              </label>
              <Input
                value={newClub.name}
                onChange={(e) => setNewClub({ ...newClub, name: e.target.value })}
                placeholder="Nombre del club"
              />
            </div>
            <div>
              <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
                Slug (Opcional)
              </label>
              <Input
                value={newClub.slug}
                onChange={(e) => setNewClub({ ...newClub, slug: e.target.value })}
                placeholder="depor-garcitas"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
                Orden
              </label>
              <Input
                type="number"
                value={newClub.order_index}
                onChange={(e) =>
                  setNewClub({
                    ...newClub,
                    order_index: Number.parseInt(e.target.value),
                  })
                }
                placeholder="0"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
              Descripción (Opcional)
            </label>
            <Input
              value={newClub.description}
              onChange={(e) => setNewClub({ ...newClub, description: e.target.value })}
              placeholder="Descripción del club"
            />
          </div>
          <div>
            <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
              Email de Notificaciones (Opcional)
            </label>
            <Input
              type="email"
              value={newClub.email}
              onChange={(e) => setNewClub({ ...newClub, email: e.target.value })}
              placeholder="club@ejemplo.com"
            />
            <p className="text-xs text-gray-500 mt-1">
              Recibirá notificaciones cuando haya pedidos relacionados al club.
            </p>
          </div>
          <div>
            <ImageUpload
              label="Logo del Club (Opcional)"
              value={newClub.logo_url}
              onChange={(url) => setNewClub({ ...newClub, logo_url: url })}
              onRemove={() => setNewClub({ ...newClub, logo_url: "" })}
            />
          </div>

          {/* Background Customization */}
          <div className="border-t pt-4 mt-4">
            <h3 className="text-sm font-bold mb-4" style={{ color: "var(--gros-black)" }}>
              Personalización de Fondo
            </h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
                  Tipo de Fondo
                </label>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    onClick={() => setNewClub({ ...newClub, background_type: "color" })}
                    variant={newClub.background_type === "color" ? "default" : "outline"}
                    className={newClub.background_type === "color" ? "font-bold" : ""}
                    style={newClub.background_type === "color" ? { backgroundColor: "var(--gros-red)", color: "var(--gros-white)" } : {}}
                  >
                    Color
                  </Button>
                  <Button
                    type="button"
                    onClick={() => setNewClub({ ...newClub, background_type: "image" })}
                    variant={newClub.background_type === "image" ? "default" : "outline"}
                    className={newClub.background_type === "image" ? "font-bold" : ""}
                    style={newClub.background_type === "image" ? { backgroundColor: "var(--gros-red)", color: "var(--gros-white)" } : {}}
                  >
                    Imagen
                  </Button>
                </div>
              </div>

              {newClub.background_type === "color" && (
                <div>
                  <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
                    Color de Fondo
                  </label>
                  <div className="grid grid-cols-3 gap-2 mb-3">
                    {[
                      { name: "Negro Gros", value: "#1a1a1a" },
                      { name: "Rojo Gros", value: "#C43A2F" },
                      { name: "Azul Gros", value: "#2E5C8A" },
                      { name: "Marrón Gros", value: "#6B3E3E" },
                      { name: "Arena Gros", value: "#F5F1E8" },
                    ].map((color) => (
                      <button
                        key={color.value}
                        type="button"
                        onClick={() => setNewClub({ ...newClub, background_value: color.value })}
                        className={`p-3 rounded border-2 text-left transition ${
                          newClub.background_value === color.value
                            ? "border-[var(--gros-red)] ring-2 ring-[var(--gros-red)]/20"
                            : "border-gray-300 hover:border-gray-400"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <div
                            className="w-6 h-6 rounded border border-gray-300"
                            style={{ backgroundColor: color.value }}
                          />
                          <span className="text-xs font-bold">{color.name}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1 text-gray-600">
                      O ingresa un color personalizado (hex):
                    </label>
                    <div className="flex gap-2">
                      <Input
                        type="text"
                        value={newClub.background_value}
                        onChange={(e) => setNewClub({ ...newClub, background_value: e.target.value })}
                        placeholder="#1a1a1a"
                        className="flex-1"
                      />
                      <input
                        type="color"
                        value={newClub.background_value}
                        onChange={(e) => setNewClub({ ...newClub, background_value: e.target.value })}
                        className="w-12 h-10 rounded border border-gray-300 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              )}

              {newClub.background_type === "image" && (
                <div>
                  <ImageUpload
                    label="Imagen de Fondo"
                    value={newClub.background_image_url}
                    onChange={(url) => setNewClub({ ...newClub, background_image_url: url })}
                    onRemove={() => setNewClub({ ...newClub, background_image_url: "" })}
                  />
                  <p className="text-xs text-gray-500 mt-2">
                    La imagen se mostrará con una superposición oscura para mantener la legibilidad del texto.
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="flex gap-2 pt-4">
            <Button
              onClick={editingClub ? () => updateClub(editingClub) : addClub}
              className="hover:opacity-90 font-bold"
              style={{ backgroundColor: "var(--gros-red)", color: "var(--gros-white)" }}
            >
              {editingClub ? "Actualizar Club" : "Crear Club"}
            </Button>
            <Button onClick={cancelEditClub} variant="outline" className="font-bold">
              Cancelar
            </Button>
          </div>
        </div>
      </Modal>

      {/* Organization Modal */}
      <Modal
        isOpen={isOrganizationModalOpen}
        onClose={cancelEditOrganization}
        title={editingOrganization ? "Editar Organización" : "Nueva Organización"}
        size="md"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
                Nombre *
              </label>
              <Input
                value={newOrganization.name}
                onChange={(e) => setNewOrganization({ ...newOrganization, name: e.target.value })}
                placeholder="Nombre de la organización"
              />
            </div>
            <div>
              <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
                Orden
              </label>
              <Input
                type="number"
                value={newOrganization.order_index}
                onChange={(e) =>
                  setNewOrganization({
                    ...newOrganization,
                    order_index: Number.parseInt(e.target.value),
                  })
                }
                placeholder="0"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
                Slug (Opcional)
              </label>
              <Input
                value={newOrganization.slug}
                onChange={(e) => setNewOrganization({ ...newOrganization, slug: e.target.value })}
                placeholder="mi-organizacion"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
              Descripción (Opcional)
            </label>
            <Input
              value={newOrganization.description}
              onChange={(e) => setNewOrganization({ ...newOrganization, description: e.target.value })}
              placeholder="Descripción de la organización"
            />
          </div>
          <div>
            <ImageUpload
              label="Logo de la Organización (Opcional)"
              value={newOrganization.logo_url}
              onChange={(url) => setNewOrganization({ ...newOrganization, logo_url: url })}
              onRemove={() => setNewOrganization({ ...newOrganization, logo_url: "" })}
            />
          </div>

          <div className="flex gap-2 pt-4">
            <Button
              onClick={editingOrganization ? () => updateOrganization(editingOrganization) : addOrganization}
              className="hover:opacity-90 font-bold"
              style={{ backgroundColor: "var(--gros-red)", color: "var(--gros-white)" }}
            >
              {editingOrganization ? "Actualizar Organización" : "Crear Organización"}
            </Button>
            <Button onClick={cancelEditOrganization} variant="outline" className="font-bold">
              Cancelar
            </Button>
          </div>
        </div>
      </Modal>

      {/* Carousel Modal */}
      <Modal
        isOpen={isCarouselModalOpen}
        onClose={cancelEditCarouselImage}
        title={editingCarouselImage ? "Editar Imagen del Carrusel" : "Nueva Imagen del Carrusel"}
        size="lg"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
                Título *
              </label>
              <Input
                value={newCarouselImage.title}
                onChange={(e) => setNewCarouselImage({ ...newCarouselImage, title: e.target.value })}
                placeholder="Título del slide"
              />
            </div>
            <div>
              <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
                Descripción (Opcional)
              </label>
              <Input
                value={newCarouselImage.description}
                onChange={(e) => setNewCarouselImage({ ...newCarouselImage, description: e.target.value })}
                placeholder="Descripción del slide"
              />
            </div>
          </div>
          <div>
            <ImageUpload
              label="Imagen del Carrusel *"
              value={newCarouselImage.image_url}
              onChange={(url) => setNewCarouselImage({ ...newCarouselImage, image_url: url })}
              onRemove={() => setNewCarouselImage({ ...newCarouselImage, image_url: "" })}
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
                Texto del Botón (Opcional)
              </label>
              <Input
                value={newCarouselImage.cta_text}
                onChange={(e) => setNewCarouselImage({ ...newCarouselImage, cta_text: e.target.value })}
                placeholder="Ver Catálogo"
              />
            </div>
            <div>
              <label className="block text-sm font-bold mb-2" style={{ color: "var(--gros-black)" }}>
                Link del Botón (Opcional)
              </label>
              <Input
                value={newCarouselImage.cta_link}
                onChange={(e) => setNewCarouselImage({ ...newCarouselImage, cta_link: e.target.value })}
                placeholder="/clubes"
              />
            </div>
          </div>
          <div className="flex gap-2 pt-4">
            <Button
              onClick={editingCarouselImage ? () => updateCarouselImage(editingCarouselImage) : addCarouselImage}
              className="hover:opacity-90 font-bold"
              style={{ backgroundColor: "var(--gros-red)", color: "var(--gros-white)" }}
            >
              {editingCarouselImage ? "Actualizar Imagen" : "Crear Imagen"}
            </Button>
            <Button onClick={cancelEditCarouselImage} variant="outline" className="font-bold">
              Cancelar
            </Button>
          </div>
        </div>
      </Modal>

      {/* Alert Modal */}
      <AlertModal
        isOpen={alertModal.isOpen}
        onClose={() => setAlertModal({ ...alertModal, isOpen: false })}
        message={alertModal.message}
        type={alertModal.type}
      />

      {/* Confirm Dialog */}
      <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        onClose={() => setConfirmDialog({ ...confirmDialog, isOpen: false })}
        onConfirm={confirmDialog.onConfirm}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmText={confirmDialog.confirmText ?? "Eliminar"}
        cancelText="Cancelar"
        variant={confirmDialog.variant ?? "danger"}
      />
    </div>
  )
}
