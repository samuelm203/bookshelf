package bookshelf

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull

/** A Book as a catalogue describes it. [cover] names its cover for [Catalogues.cover]. */
data class CatalogueBook(
    val details: BookDetails,
    val cover: String?,
    /** Title of the work, if it may differ from that of the edition. */
    val workTitle: String? = null,
    /** Median over all editions, for when nobody knows the number of pages of this one. */
    val typicalPageCount: Int? = null,
)

/** What to look for: an ISBN-13, or words from a title or an author. */
sealed interface CatalogueQuery {
    data class Isbn(val isbn13: String) : CatalogueQuery

    /** [language] is the ISO 639-1 code of the one the Owner prefers, if known. */
    data class Words(val text: String, val language: String?) : CatalogueQuery
}

/** An outside source of Books. */
interface Catalogue {
    val name: String

    /** Address of the search, on a fixed host. */
    fun searchUrl(query: CatalogueQuery): String

    /** Sent with the search only. */
    val searchHeaders: Map<String, String> get() = emptyMap()

    /** Reads an answer, skipping what it does not understand. Throws if it is not an answer to a search at all. */
    fun parse(answer: JsonObject, query: CatalogueQuery): List<CatalogueBook>

    /** Address at which to ask for the number of pages of one edition, on a fixed host; null if the search tells it. */
    fun pageCountUrl(isbn13: String): String? = null

    /** Reads the answer from [pageCountUrl]. */
    fun parsePageCount(answer: JsonObject, isbn13: String): Int? = null

    /** Address of a cover, on a fixed host; null if [cover] is not one of this catalogue's. */
    fun coverUrl(cover: String, small: Boolean): String?

    /** Whether covers may come from this host. */
    fun hostsCovers(host: String): Boolean
}

private val queryNoise = Regex("[^\\p{L}\\p{M}\\p{N}'’.]+")

/** Reads what the Owner typed. Words lose the signs and capitals that mean something in a catalogue's query language. */
fun catalogueQuery(text: String, language: String?): CatalogueQuery =
    toIsbn13(text)?.let { CatalogueQuery.Isbn(it) }
        ?: CatalogueQuery.Words(text.replace(queryNoise, " ").trim().lowercase(), language)

// Catalogues leave out fields or change their type now and then, which should cost that field and not the search.

fun JsonObject.objectAt(name: String): JsonObject? = this[name] as? JsonObject

fun JsonObject.objectsAt(name: String): List<JsonObject> = (this[name] as? JsonArray).orEmpty().filterIsInstance<JsonObject>()

fun JsonObject.textAt(name: String): String? = this[name]?.text()

/** All texts of a list, or the only one if it is not a list. */
fun JsonObject.textsAt(name: String): List<String> = when (val value = this[name]) {
    is JsonArray -> value.mapNotNull { it.text() }
    else -> listOfNotNull(value?.text())
}

fun JsonObject.numberAt(name: String): Int? = (this[name] as? JsonPrimitive)?.intOrNull

private fun JsonElement.text(): String? = (this as? JsonPrimitive)?.contentOrNull
