"use client"

import { WhatsAppButton } from "./whatsapp-button"
import { WHATSAPP_NUMBER } from "@/lib/contact"

export function FloatingWhatsApp() {
  return (
    <div className="fixed bottom-6 right-6 z-50 animate-bounce">
      <WhatsAppButton
        message="Hola Gros Indumentaria! Quiero consultar sobre vuestros productos."
        phoneNumber={WHATSAPP_NUMBER}
      />
    </div>
  )
}
