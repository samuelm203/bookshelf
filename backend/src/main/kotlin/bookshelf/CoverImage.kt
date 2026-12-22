package bookshelf

private val jpeg = byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte())
private val png = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)

/** The cover of a Book, with its media type. */
class CoverImage(val type: String, val bytes: ByteArray)

/** Recognises an image by its content, whatever its sender claims it to be; null if it is no JPEG, PNG or WebP. */
fun coverImage(bytes: ByteArray): CoverImage? {
    fun has(signature: ByteArray, at: Int = 0) =
        bytes.size > at + signature.size && signature.indices.all { bytes[at + it] == signature[it] }
    val type = when {
        has(jpeg) -> "image/jpeg"
        has(png) -> "image/png"
        has("RIFF".toByteArray()) && has("WEBP".toByteArray(), at = 8) -> "image/webp"
        else -> return null
    }
    return CoverImage(type, bytes)
}
