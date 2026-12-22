package bookshelf

import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.MockRequestHandleScope
import io.ktor.client.engine.mock.respond
import io.ktor.client.request.HttpRequestData
import io.ktor.client.request.HttpResponseData
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds

typealias Answer = suspend MockRequestHandleScope.(HttpRequestData) -> HttpResponseData

const val GOOGLE_KEY = "secret-google-key"

val JPEG = byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte(), 0xE0.toByte()) + ByteArray(100) { it.toByte() }

/** Stands in for the outside catalogues, by host, and remembers what it was asked. */
class FakeCatalogues(private vararg val hosts: Pair<String, Answer>) {
    val requests = CopyOnWriteArrayList<HttpRequestData>()
    val askedHosts get() = requests.map { it.url.host }

    fun catalogues(googleKey: String? = GOOGLE_KEY, timeout: Duration = 5.seconds) = Catalogues(
        MockEngine { request ->
            requests += request
            val answer = hosts.toMap()[request.url.host] ?: error("Nobody should ask ${request.url.host}.")
            answer(request)
        },
        googleKey,
        timeout,
    )
}

fun answer(body: String, status: HttpStatusCode = HttpStatusCode.OK): Answer = { respond(body, status) }
fun image(bytes: ByteArray): Answer = { respond(bytes, headers = headersOf(HttpHeaders.ContentType, "image/jpeg")) }
fun redirect(to: String): Answer = { respond("", HttpStatusCode.Found, headersOf(HttpHeaders.Location, to)) }
