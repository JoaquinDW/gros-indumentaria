import { type NextRequest, NextResponse } from "next/server"
import { MercadoPagoConfig, Preference } from "mercadopago"
import { createClient } from "@supabase/supabase-js"
import { priceCheckoutItems } from "@/lib/pricing"

export async function POST(request: NextRequest) {
  try {
    const { items: cartItems, customerData } = await request.json()

    // Validate access token
    const accessToken = process.env.MERCADOPAGO_ACCESS_TOKEN
    if (!accessToken || accessToken === "YOUR_ACCESS_TOKEN_HERE") {
      return NextResponse.json(
        {
          error: "Mercado Pago no está configurado. Por favor configura MERCADOPAGO_ACCESS_TOKEN en .env.local",
        },
        { status: 500 }
      )
    }

    // Initialize Mercado Pago SDK
    const client = new MercadoPagoConfig({
      accessToken: accessToken,
      options: { timeout: 5000 },
    })

    const preference = new Preference(client)

    // Initialize Supabase client with service role key
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )

    // Price every item from the database (base or fabric price, minus any
    // active discount). The prices the browser sends are never trusted.
    if (!Array.isArray(cartItems) || cartItems.length === 0) {
      return NextResponse.json({ error: "Tu carrito está vacío" }, { status: 400 })
    }
    const productIds = [...new Set(cartItems.map((item: any) => Number(item?.productId)))].filter(Number.isInteger)
    const { data: products, error: productsError } = await supabase
      .from("products")
      .select("id, price, price_on_request, fabrics, discount_percent, discount_ends_at, active")
      .in("id", productIds)

    if (productsError) {
      console.error("Error loading products for checkout:", productsError)
      return NextResponse.json(
        { error: "Error al procesar el pago. Por favor intenta nuevamente." },
        { status: 500 }
      )
    }

    const pricing = priceCheckoutItems(cartItems, products || [])
    if (!pricing.ok) {
      return NextResponse.json({ error: pricing.error }, { status: 400 })
    }
    const items = pricing.items

    // Build items array for Mercado Pago
    const mpItems = items.map((item: any) => {
      const personalizationParts = []
      if (item.personalizationName) personalizationParts.push(`Nombre: ${item.personalizationName}`)
      if (item.personalizationNumber) personalizationParts.push(`Número: ${item.personalizationNumber}`)
      const description = personalizationParts.length > 0 ? personalizationParts.join(", ") : "Sin personalización"

      return {
        id: item.productId.toString(),
        title: `${item.name} (${item.size}, ${item.color})`,
        description,
        picture_url: item.image,
        category_id: "clothing",
        quantity: item.quantity,
        currency_id: "ARS",
        unit_price: Number(item.price),
      }
    })

    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000"
    const externalReference = `ORDER-${Date.now()}`

    // Build back URLs
    const successUrl = `${baseUrl}/checkout/success?method=mercadopago&ref=${externalReference}`
    const failureUrl = `${baseUrl}/checkout/error?ref=${externalReference}`
    const pendingUrl = `${baseUrl}/checkout/pending?ref=${externalReference}`

    // Create preference with all required data
    const preferenceData: any = {
      items: mpItems,
      back_urls: {
        success: successUrl,
        failure: failureUrl,
        pending: pendingUrl,
      },
      external_reference: externalReference,
      statement_descriptor: "GROS INDUMENTARIA",
    }

    // Add payer information if available
    if (customerData.name && customerData.email) {
      preferenceData.payer = {
        name: customerData.name,
        email: customerData.email,
      }

      if (customerData.phone) {
        preferenceData.payer.phone = {
          area_code: "",
          number: customerData.phone,
        }
      }

      if (customerData.address) {
        preferenceData.payer.address = {
          street_name: customerData.address,
          zip_code: customerData.cp || "",
        }
      }
    }

    // Add metadata
    preferenceData.metadata = {
      customer_name: customerData.name,
      customer_email: customerData.email,
      customer_phone: customerData.phone,
      customer_address: customerData.address,
      customer_province: customerData.provinceName || customerData.province,
      customer_locality: customerData.locality,
      customer_cp: customerData.cp,
      customer_notes: customerData.notes,
      delivery_method: customerData.deliveryMethod,
      club_id: customerData.clubId,
    }

    // Only add notification_url and auto_return in production (Mercado Pago rejects localhost)
    if (!baseUrl.includes("localhost")) {
      preferenceData.notification_url = `${baseUrl}/api/webhooks/mercadopago`
      // Send the buyer back to the site after an approved payment, so the
      // success page can confirm the payment even if the webhook fails
      preferenceData.auto_return = "approved"
    }

    console.info("Creating Mercado Pago preference", {
      itemCount: mpItems.length,
    })

    // Create the preference
    const response = await preference.create({ body: preferenceData })

    // Create order with "pending" status BEFORE redirecting to MercadoPago
    // This ensures we have a record even if the webhook fails
    const { error: orderError } = await supabase
      .from("orders")
      .insert({
        order_number: externalReference,
        customer_name: customerData.name || "",
        customer_email: customerData.email || "",
        customer_phone: customerData.phone || "",
        customer_address: customerData.address || "",
        customer_province: customerData.provinceName || customerData.province || "",
        customer_locality: customerData.locality || "",
        customer_cp: customerData.cp || "",
        items: items,
        total_amount: mpItems.reduce((sum: number, item: any) => sum + item.unit_price * item.quantity, 0),
        status: "pending",
        payment_status: "pending",
        payment_method: "mercado_pago",
        external_reference: externalReference,
        mercado_pago_preference_id: response.id,
        notes: customerData.notes || "",
        delivery_method: customerData.deliveryMethod || "correo",
        club_id: customerData.clubId ? parseInt(customerData.clubId) : null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })

    if (orderError) {
      console.error("Error creating pending order:", orderError)
      // Continue anyway - the webhook will create the order if this fails
    } else {
      console.log("Pending order created")
    }

    // Return the init_point (checkout URL)
    return NextResponse.json({
      id: response.id,
      redirectUrl: response.init_point,
      sandboxUrl: response.sandbox_init_point,
    })
  } catch (error) {
    console.error("Error creating preference:", error)
    return NextResponse.json(
      {
        error: "Error al procesar el pago. Por favor intenta nuevamente.",
      },
      { status: 500 }
    )
  }
}
