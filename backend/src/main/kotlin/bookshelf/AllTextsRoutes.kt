package bookshelf

import io.ktor.http.HttpStatusCode
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.get
import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.Serializable

@Serializable
private data class AllTextsResponse(val texts: List<TextOfBookResponse>)

@Serializable
private data class TextOfBookResponse(
    /** As in the paths: notes or quotes. */
    val kind: String,
    val bookId: Long,
    val title: String,
    val authors: List<String>,
    val id: Long,
    val text: String,
    val date: String,
    val page: Int?,
    /** Only a Quote has it. */
    @EncodeDefault(EncodeDefault.Mode.NEVER) val isPublic: Boolean? = null,
)

/** The Notes and Quotes of all Books together, for the Owner to look through. */
fun Route.allTexts(books: BookStore, notes: NoteStore, quotes: QuoteStore, sessions: Sessions) {
    get("/notes-and-quotes") {
        if (!call.isOwner(sessions)) return@get call.respond(HttpStatusCode.Unauthorized)
        val texts = quotes.all().map { "quotes" to it } + notes.all().map { "notes" to it }
        // Read after the texts, so that a Book added in between is not missing.
        val details = books.all().associate { it.id to it.details }
        call.respond(
            AllTextsResponse(
                texts.sortedByDescending { (_, text) -> text.second.details.date }.mapNotNull { (kind, ofBook) ->
                    val (bookId, text) = ofBook
                    // The Book may have been removed in between.
                    val book = details[bookId] ?: return@mapNotNull null
                    TextOfBookResponse(
                        kind, bookId, book.title, book.authors,
                        text.id, text.details.text, text.details.date, text.details.page, text.isPublic,
                    )
                },
            ),
        )
    }
}
