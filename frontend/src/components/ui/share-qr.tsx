import { useEffect, useState } from "react"
import { Skeleton } from "@/components/ui/skeleton"

export function ShareQr({ value, label }: { value: string; label: string }) {
  const [qr, setQr] = useState<{ value: string; image: string }>()
  useEffect(() => {
    let current = true
    void import("qrcode").then(({ toDataURL }) => toDataURL(value, { width: 192, margin: 2 }))
      .then(image => { if (current) setQr({ value, image }) })
      .catch(() => { if (current) setQr({ value, image: "" }) })
    return () => { current = false }
  }, [value])
  if (qr?.value !== value) return <Skeleton className="size-48 print:hidden" />
  return qr.image ? <img src={qr.image} alt={label} width={192} height={192} /> : <p>QR code unavailable.</p>
}
