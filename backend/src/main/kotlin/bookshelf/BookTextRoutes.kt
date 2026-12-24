package bookshelf

import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.request.receive
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.delete
import io.ktor.server.routing.get
import io.ktor.server.routing.post
import io.ktor.server.routing.put
import io.ktor.server.routing.route
import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.Serializable
import java.time.Clock
import java.time.LocalDate

@Serializable
private data class BookTextResponse(
    val id: Long,
    val text: String,
    val date: String,
    val page: Int?,
    /** Only a Quote has it. */
    @EncodeDefault(EncodeDefault.Mode.NEVER) val isPublic: Boolean? = null,
)

fun Route.notes(store: NoteStore, sessions: Sessions, clock: Clock) = bookTexts("notes", store, sessions, clock)

fun Route.quotes(store: QuoteStore, sessions: Sessions, clock: Clock) {
    bookTexts("quotes", store, sessions, clock)
    route("/books/{id}/quotes/{textId}/public") {
        put { call.setPublic(store, true) }
        delete { call.setPublic(store, false) }
    }
}

private suspend fun ApplicationCall.setPublic(store: QuoteStore, isPublic: Boolean) {
    val bookId = idOf("id") ?: return respond(HttpStatusCode.NotFound)
    val id = idOf("textId") ?: return respond(HttpStatusCode.NotFound)
    respond(if (store.setPublic(bookId, id, isPublic)) HttpStatusCode.NoContent else HttpStatusCode.NotFound)
}

private fun Route.bookTexts(name: String, store: BookTextStore, sessions: Sessions, clock: Clock) {
    route("/books/{id}/$name") {
        get {
            // Private, unlike the Book itself.
            if (!call.isOwner(sessions)) return@get call.respond(HttpStatusCode.Unauthorized)
            val texts = call.idOf("id")?.let { store.of(it) } ?: return@get call.respond(HttpStatusCode.NotFound)
            call.respond(mapOf(name to texts.map { it.toResponse() }))
        }

        post {
            val bookId = call.idOf("id") ?: return@post call.respond(HttpStatusCode.NotFound)
            val details = call.receiveTextDetails(clock) ?: return@post
            when (val added = store.add(bookId, details, call.entryKey)) {
                is TextAddition.Done -> call.respond(HttpStatusCode.Created, added.text.toResponse())
                TextAddition.NoBook -> call.respond(HttpStatusCode.NotFound)
                TextAddition.Repeated -> call.respond(HttpStatusCode.NoContent)
            }
        }

        route("/{textId}") {
            put {
                val bookId = call.idOf("id") ?: return@put call.respond(HttpStatusCode.NotFound)
                val id = call.idOf("textId") ?: return@put call.respond(HttpStatusCode.NotFound)
                val details = call.receiveTextDetails(clock) ?: return@put
                val edited = store.edit(bookId, id, details) ?: return@put call.respond(HttpStatusCode.NotFound)
                call.respond(edited.toResponse())
            }

            delete {
                val bookId = call.idOf("id") ?: return@delete call.respond(HttpStatusCode.NotFound)
                val id = call.idOf("textId") ?: return@delete call.respond(HttpStatusCode.NotFound)
                call.respond(if (store.remove(bookId, id)) HttpStatusCode.NoContent else HttpStatusCode.NotFound)
            }
        }
    }
}

private fun ApplicationCall.idOf(parameter: String): Long? = parameters[parameter]?.toLongOrNull()

/** Reads valid details, or answers the request with what is wrong and returns null. */
private suspend fun ApplicationCall.receiveTextDetails(clock: Clock): BookTextDetails? {
    val details = receive<BookTextDetails>().tidied()
    val problems = details.problems(today = LocalDate.now(clock))
    if (problems.isEmpty()) return details
    respond(HttpStatusCode.BadRequest, ProblemsResponse(problems))
    return null
}

private fun BookText.toResponse() = BookTextResponse(id, details.text, details.date, details.page, isPublic)
