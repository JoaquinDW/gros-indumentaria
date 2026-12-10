import { MercadoPagoConfig, Payment } from "mercadopago"
import { createClient } from "@supabase/supabase-js"
import { notifyRelatedClubs, sendAdminNotification, sendCustomerNotification } from "@/lib/email"

/**
 * Order statuses the admin manages after a payment is confirmed. A payment
 * notification must never move an order out of these (e.g. a late webhook
 * retry turning "En producción" back into "Aprobado").
 */
const ADMIN_MANAGED_STATUSES = ["in_production", "shipped", "delivered"]

/**
 * Maps a Mercado Pago payment status to the order statuses the admin panel uses
 * (pending, approved, in_production, shipped, delivered, rejected).
 */
function mapPaymentStatusToOrderStatus(paymentStatus: string): string {
  switch (paymentStatus) {
    case "approved":
      return "approved"
    case "rejected":
    case "cancelled":
    case "refunded":
    case "charged_back":
      return "rejected"
    default:
      // pending, in_process, authorized, in_mediation
      return "pending"
  }
}

function nextOrderStatus(currentStatus: string | undefined, paymentStatus: string): string | undefined {
  const mapped = mapPaymentStatusToOrderStatus(paymentStatus)
  // Refunds and chargebacks always win: the money is gone.
  if (paymentStatus === "refunded" || paymentStatus === "charged_back") return mapped
  if (currentStatus && ADMIN_MANAGED_STATUSES.includes(currentStatus)) return undefined
  return mapped
}

export type SyncResult = {
  externalReference: string | null
  paymentStatus: string
  orderStatus?: string
}

/**
 * Fetches a payment from Mercado Pago and stores its real status on the order.
 * Safe to call any number of times for the same payment (webhook retries, the
 * buyer reloading the success page): notifications for a new paid order are
 * sent only once, on the first transition to "approved".
 */
export async function syncMercadoPagoPayment(paymentId: string | number): Promise<SyncResult> {
  const accessToken = process.env.MERCADOPAGO_ACCESS_TOKEN
  if (!accessToken || accessToken === "YOUR_ACCESS_TOKEN_HERE") {
    throw new Error("Mercado Pago access token not configured")
  }

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

  const payment = new Payment(new MercadoPagoConfig({ accessToken }))
  const paymentInfo = await payment.get({ id: paymentId })

  const { status, status_detail, external_reference, transaction_amount, metadata, payer, additional_info } =
    paymentInfo
  const paymentStatus = status || "pending"

  console.info("Mercado Pago payment status retrieved", { status: paymentStatus, statusDetail: status_detail })

  const { data: existingOrder, error: fetchError } = external_reference
    ? await supabase.from("orders").select("*").eq("external_reference", external_reference).maybeSingle()
    : { data: null, error: null }

  if (fetchError) {
    throw new Error(`Database fetch failed: ${fetchError.message}`)
  }

  const paymentFields = {
    mercado_pago_payment_id: String(paymentId),
    payment_status: paymentStatus,
    payment_status_detail: status_detail,
    transaction_amount,
    updated_at: new Date().toISOString(),
  }

  let becameApproved = false
  let orderStatus: string | undefined

  if (existingOrder) {
    // Several payments can exist for one order (e.g. a rejected card, then a
    // good one). Never let a later notification about a failed attempt undo
    // an approved payment.
    if (existingOrder.payment_status === "approved" && paymentStatus !== "approved") {
      const isSamePayment = String(existingOrder.mercado_pago_payment_id) === String(paymentId)
      const isReversal = paymentStatus === "refunded" || paymentStatus === "charged_back"
      if (!isSamePayment || !isReversal) {
        console.info(`Ignoring ${paymentStatus} payment: order is already paid`)
        return { externalReference: external_reference ?? null, paymentStatus, orderStatus: existingOrder.status }
      }
    }

    orderStatus = nextOrderStatus(existingOrder.status, paymentStatus)
    const update = { ...paymentFields, ...(orderStatus ? { status: orderStatus } : {}) }

    if (paymentStatus === "approved") {
      // Conditional update: only one concurrent caller (webhook vs. success
      // page) gets a row back, so the "new order" emails go out exactly once.
      const { data: updated, error } = await supabase
        .from("orders")
        .update(update)
        .eq("id", existingOrder.id)
        .neq("payment_status", "approved")
        .select("id")

      if (error) throw new Error(`Database update failed: ${error.message}`)
      becameApproved = (updated?.length ?? 0) > 0

      if (!becameApproved) {
        // Already approved before: still refresh the payment details.
        const { error: refreshError } = await supabase
          .from("orders")
          .update(paymentFields)
          .eq("id", existingOrder.id)
        if (refreshError) throw new Error(`Database update failed: ${refreshError.message}`)
      }
    } else {
      const { error } = await supabase.from("orders").update(update).eq("id", existingOrder.id)
      if (error) throw new Error(`Database update failed: ${error.message}`)
    }
  } else {
    // Fallback: the order row was not created by create-preference.
    console.warn("Order not found; creating it from verified payment data")
    orderStatus = mapPaymentStatusToOrderStatus(paymentStatus)

    const { error } = await supabase.from("orders").insert({
      order_number: external_reference || `ORDER-${paymentId}`,
      customer_name: metadata?.customer_name || payer?.first_name || "N/A",
      customer_email: metadata?.customer_email || payer?.email || "N/A",
      customer_phone: metadata?.customer_phone || payer?.phone?.number || "",
      customer_address: metadata?.customer_address || "",
      customer_province: metadata?.customer_province || "",
      customer_locality: metadata?.customer_locality || "",
      customer_cp: metadata?.customer_cp || "",
      items: additional_info?.items || [],
      total_amount: transaction_amount,
      external_reference,
      payment_method: "mercado_pago",
      notes: metadata?.customer_notes || "",
      delivery_method: metadata?.delivery_method || "correo",
      club_id: metadata?.club_id ? parseInt(metadata.club_id) : null,
      created_at: new Date().toISOString(),
      status: orderStatus,
      ...paymentFields,
    })

    if (error) throw new Error(`Database insert failed: ${error.message}`)
    becameApproved = paymentStatus === "approved"
  }

  if (becameApproved) {
    try {
      const { data: fullOrder } = await supabase
        .from("orders")
        .select("*")
        .eq("external_reference", external_reference)
        .single()

      if (fullOrder) {
        await notifyRelatedClubs(fullOrder, "new_order", supabase)
        await sendCustomerNotification(fullOrder, "new_order")
        await sendAdminNotification(fullOrder, "new_order")
      }
    } catch (emailError) {
      console.error("Error sending notifications:", emailError)
    }
  }

  return { externalReference: external_reference ?? null, paymentStatus, orderStatus }
}
