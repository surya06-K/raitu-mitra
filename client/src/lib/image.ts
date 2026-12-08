const MAX_SIDE = 1280
const MAX_CHARS = 1_300_000 // base64 length, about 1 MB of JPEG

/** Downscale and re-encode a photo as a JPEG data URL small enough to upload. */
export async function compressImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode().catch(() => { throw new Error('This photo format could not be read. Try a JPG or PNG photo.') })
    let scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
    for (let attempt = 0; attempt < 8; attempt++) {
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) break
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      const out = canvas.toDataURL('image/jpeg', Math.max(0.5, 0.85 - attempt * 0.1))
      if (out.length <= MAX_CHARS) return out
      scale *= 0.85
    }
    throw new Error('Could not shrink this photo. Please try another one.')
  } finally {
    URL.revokeObjectURL(url)
  }
}
