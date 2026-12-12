import { ApiError } from "./api"

export function encodeImage(file: File): Promise<string> {
  if (!file.size || file.size > 5 * 1024 * 1024) {
    return Promise.reject(new ApiError(400, "Choose a JPEG, PNG, or WebP image of up to 5 MB."))
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    const failed = () => reject(new ApiError(400, "Could not read the selected image."))
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result.split(",")[1] : undefined
      if (content) resolve(content)
      else failed()
    }
    reader.onerror = failed
    reader.onabort = failed
    reader.readAsDataURL(file)
  })
}

export async function vendorProfilePayload(data: FormData) {
  const file = data.get("logo_file")
  data.delete("logo_file")
  const fields = Object.fromEntries(data)
  return file instanceof File ? {
    ...fields, logo_upload: await encodeImage(file), request_id: crypto.randomUUID(),
  } : fields
}
