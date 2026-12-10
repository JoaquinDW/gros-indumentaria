import { type NextRequest, NextResponse } from "next/server"
import crypto from "crypto"
import { syncMercadoPagoPayment } from "@/lib/mercadopago-sync"

/**
 * Validates MercadoPago webhook signature
 * Documentation: https://www.mercadopago.com.ar/developers/es/docs/your-integrations/notifications/webhooks
 */
function validateWebhookSignature(
  xSignature: string | null,
  xRequestId: string | null,
  dataId: string,
  secret: string
): boolean {
  if (!xSignature || !xRequestId) {
    return false
  }

  // Parse x-signature header (format: "ts=...,v1=...")
  const parts = xSignature.split(",")
  let ts: string | null = null
  let hash: string | null = null

  for (const part of parts) {
    const [key, value] = part.split("=")
    if (key === "ts") ts = value
    if (key === "v1") hash = value
  }

  if (!ts || !hash) {
    return false
  }

  // Build the manifest string
  const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`

  // Calculate HMAC-SHA256
  const calculatedHash = crypto
    .createHmac("sha256", secret)
    .update(manifest)
    .digest("hex")

  return calculatedHash === hash
}

/**
 * Mercado Pago Webhook Handler
 * Receives payment notifications from Mercado Pago and saves them as source of truth
 * Documentation: https://www.mercadopago.com.ar/developers/es/docs/your-integrations/notifications/webhooks
 */
export async function POST(request: NextRequest) {
  try {
    // Get headers for signature validation
    const xSignature = request.headers.get("x-signature")
    const xRequestId = request.headers.get("x-request-id")

    // Get the notification data
    const body = await request.json()

    // Only payment notifications matter. Mercado Pago also sends unsigned
    // IPN-style pings (topic=merchant_order, ...): acknowledge them so they
    // are not retried forever.
    const { type, data } = body
    console.info("Mercado Pago webhook received", { type, hasDataId: Boolean(data?.id) })
    // MP signs the id it puts in the query string (data.id), lowercased.
    const dataId = (request.nextUrl.searchParams.get("data.id") ?? data?.id?.toString() ?? "").toLowerCase()

    if (type !== "payment" || !dataId) {
      return NextResponse.json({ success: true })
    }

    // Validate webhook signature if secret is configured
    const webhookSecret = process.env.MERCADOPAGO_WEBHOOK_SECRET
    if (webhookSecret && webhookSecret !== "YOUR_WEBHOOK_SECRET_HERE") {
      if (!validateWebhookSignature(xSignature, xRequestId, dataId, webhookSecret)) {
        console.error("Invalid webhook signature")
        return NextResponse.json({ error: "Invalid signature" }, { status: 401 })
      }
    } else {
      console.warn("Webhook signature validation skipped - MERCADOPAGO_WEBHOOK_SECRET not configured")
    }

    // The payment is always re-read from Mercado Pago, so the body is never trusted.
    const result = await syncMercadoPagoPayment(dataId)
    return NextResponse.json({ success: true, status: result.paymentStatus })

  } catch (error) {
    console.error("Error processing webhook:", error)
    // Return 500 so MercadoPago retries the webhook
    return NextResponse.json(
      {
        error: "Internal server error",
        success: false,
      },
      { status: 500 }
    )
  }
}

// Optionally handle GET requests (for webhook verification)
export async function GET() {
  return NextResponse.json({ status: "Webhook endpoint is active" })
}
