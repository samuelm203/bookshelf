package bookshelf

import java.nio.file.Path
import kotlin.io.path.Path

data class Config(
    val database: Path,
    val passwordHash: String,
    val port: Int = 8080,
    /** Only send the session cookie over HTTPS. Turn off for local development only. */
    val secureCookie: Boolean = true,
    /** Header in which a trusted proxy passes on the client's address; null when there is no proxy. */
    val clientIpHeader: String? = null,
    /** Directory of the built frontend; null serves the API alone. */
    val frontend: Path? = null,
    /** Without a key, Google Books is never asked. */
    val googleBooksKey: String? = null,
) {
    init {
        require(isPasswordHash(passwordHash)) {
            "BOOKSHELF_PASSWORD_HASH must be an Argon2id hash. Create one with the hash-password command."
        }
    }

    companion object {
        fun from(env: Map<String, String>): Config {
            fun value(name: String) = env[name]?.takeIf { it.isNotBlank() }
            return Config(
                database = Path(value("BOOKSHELF_DATABASE") ?: "data/bookshelf.db"),
                passwordHash = value("BOOKSHELF_PASSWORD_HASH").orEmpty(),
                port = (value("PORT") ?: "8080").let {
                    requireNotNull(it.toIntOrNull()) { "PORT must be a number, but is '$it'." }
                },
                secureCookie = (value("BOOKSHELF_SECURE_COOKIE") ?: "true").let {
                    requireNotNull(it.toBooleanStrictOrNull()) { "BOOKSHELF_SECURE_COOKIE must be true or false, but is '$it'." }
                },
                clientIpHeader = value("BOOKSHELF_CLIENT_IP_HEADER"),
                frontend = value("BOOKSHELF_FRONTEND")?.let(::Path),
                googleBooksKey = value("BOOKSHELF_GOOGLE_BOOKS_KEY")?.trim(),
            )
        }
    }
}
