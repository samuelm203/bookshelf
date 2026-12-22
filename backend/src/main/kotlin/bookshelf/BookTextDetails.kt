package bookshelf

import kotlinx.serialization.Serializable
import java.time.LocalDate
import java.time.format.DateTimeParseException

private const val MAX_LENGTH = 10_000

/** What the Owner enters for a Note or a Quote. The page may exceed the Book's page count, because editions differ. */
@Serializable
data class BookTextDetails(
    val text: String = "",
    /** ISO local date. */
    val date: String = "",
    val page: Int? = null,
) {
    /** Unifies line breaks and drops blank lines around the text, but keeps its indentation. */
    fun tidied() = copy(
        text = text.lines().dropWhile { it.isBlank() }.joinToString("\n").trimEnd(),
        date = date.trim(),
    )

    /** What is wrong with these tidied details, by field; empty if nothing is. */
    fun problems(today: LocalDate): Map<String, String> = buildMap {
        when {
            text.isEmpty() -> put("text", "Enter a text.")
            text.length > MAX_LENGTH -> put("text", "Use at most $MAX_LENGTH characters. These are ${text.length}.")
        }
        val day = date.toDate()
        when {
            day == null -> put("date", "Enter a valid date.")
            // The Owner's browser may already be a day ahead of the server.
            day > today.plusDays(1) -> put("date", "This date is in the future.")
        }
        if (page != null && page < 1) put("page", "Enter a page number of 1 or more.")
    }
}

private fun String.toDate(): LocalDate? = try {
    LocalDate.parse(this).takeIf { it.year in 1..9999 }
} catch (_: DateTimeParseException) {
    null
}
