import type { NextRequest } from "next/server"
import { noStoreJson } from "@/lib/http/no-store-json"
import { syncMercadoPagoPayment } from "@/lib/mercadopago-sync"

/**
 * Called by the checkout result pages with the payment_id Mercado Pago appends
 * to the back_url. It re-reads the payment from Mercado Pago (the client's data
 * is never trusted) and records its real status on the order, so a paid order
 * is confirmed even when the webhook never arrives.
 */
export async function POST(request: NextRequest) {
  try {
    const { paymentId } = await request.json()

    if (!paymentId || !/^\d+$/.test(String(paymentId))) {
      return noStoreJson({ error: "paymentId inválido" }, { status: 400 })
    }

    const result = await syncMercadoPagoPayment(String(paymentId))
    return noStoreJson({ status: result.paymentStatus, ref: result.externalReference })
  } catch (error) {
    console.error("Error verifying payment:", error)
    return noStoreJson({ error: "No se pudo verificar el pago" }, { status: 500 })
  }
}
