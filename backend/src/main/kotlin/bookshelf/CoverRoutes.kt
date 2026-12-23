package bookshelf

import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.response.header
import io.ktor.server.response.respond
import io.ktor.server.response.respondBytes
import io.ktor.server.routing.Route
import io.ktor.server.routing.delete
import io.ktor.server.routing.get
import io.ktor.server.routing.route
import java.security.MessageDigest

/** The covers of Books on the shelf, which everyone may see. */
fun Route.covers(covers: CoverStore) {
    route("/books/{id}/cover") {
        get {
            val cover = call.bookId()?.let { covers.find(it) } ?: return@get call.respond(HttpStatusCode.NotFound)
            val tag = "\"${MessageDigest.getInstance("SHA-256").digest(cover.bytes).toHexString()}\""
            call.response.header(HttpHeaders.ETag, tag)
            // The address names the Book and not the image, so a browser must ask whether its copy is still the right one.
            call.response.header(HttpHeaders.CacheControl, "public, no-cache")
            if (call.request.headers[HttpHeaders.IfNoneMatch] == tag) return@get call.respond(HttpStatusCode.NotModified)
            call.respondCover(cover)
        }

        delete {
            val removed = call.bookId()?.let { covers.remove(it) } ?: false
            call.respond(if (removed) HttpStatusCode.NoContent else HttpStatusCode.NotFound)
        }
    }
}

suspend fun ApplicationCall.respondCover(cover: CoverImage) {
    response.header("X-Content-Type-Options", "nosniff")
    respondBytes(cover.bytes, ContentType.parse(cover.type))
}
