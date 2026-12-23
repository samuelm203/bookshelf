package bookshelf

import io.ktor.client.engine.mock.respond
import io.ktor.client.request.get
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.encodeURLParameter
import kotlinx.coroutines.awaitCancellation
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.IOException
import java.nio.file.Path
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Duration.Companion.milliseconds

private const val OPEN_LIBRARY = "openlibrary.org"
private const val GOOGLE = "www.googleapis.com"

private const val DUNE_AT_OPEN_LIBRARY = """{"numFound":1,"start":0,"docs":[{
    "title":"Dune","author_name":["Frank Herbert"],"first_publish_year":1965,"number_of_pages_median":592,"cover_i":11481354,
    "isbn":["9780441013593","9783453317178"],"publisher":["Ace","Heyne"],"language":["eng","ger"],
    "editions":{"numFound":1,"start":0,"docs":[{"key":"/books/OL1M","title":"Der Wüstenplanet","isbn":["345331717X","9783453317178"],
        "publisher":["Heyne"],"language":["ger"],"cover_i":77}]}}]}"""

private const val DUNE_FROM_OPEN_LIBRARY = """{"details":{"title":"Der Wüstenplanet","authors":["Frank Herbert"],
    "isbn":"9783453317178","firstPublished":1965,"publisher":"Heyne","language":"de","pageCount":592},"cover":"openlibrary:77"}"""

private const val DUNE_AT_GOOGLE = """{"kind":"books#volumes","totalItems":1,"items":[{"kind":"books#volume","id":"B1hSG45JCX4C",
    "volumeInfo":{"title":"Dune","authors":["Frank Herbert"],"publisher":"Penguin","publishedDate":"2005-08-02",
        "industryIdentifiers":[{"type":"OTHER","identifier":"UOM:39015"},{"type":"ISBN_10","identifier":"0441013597"}],
        "pageCount":528,"language":"en-GB","imageLinks":{"thumbnail":"http://books.google.com/books/content?id=B1hSG45JCX4C"}}}]}"""

private const val DUNE_FROM_GOOGLE = """{"details":{"title":"Dune","authors":["Frank Herbert"],"isbn":"9780441013593",
    "firstPublished":null,"publisher":"Penguin","language":"en","pageCount":528},"cover":"google:B1hSG45JCX4C"}"""

private const val NOTHING_AT_OPEN_LIBRARY = """{"numFound":0,"start":0,"docs":[]}"""
private const val NOTHING_AT_GOOGLE = """{"kind":"books#volumes","totalItems":0}"""

private suspend fun Owner.search(query: String, language: String = "de-CH,de;q=0.9,en;q=0.8"): HttpResponse =
    get("/api/catalogue/search?q=${query.encodeURLParameter()}", language)

private fun found(result: String, source: String, incomplete: Boolean = false) =
    Json.parseToJsonElement("""{"results":[$result],"source":"$source","incomplete":$incomplete}""")

private fun nothing(incomplete: Boolean = false) =
    Json.parseToJsonElement("""{"results":[],"source":null,"incomplete":$incomplete}""")

private fun openLibraryWork(title: String, author: String, isbn: String? = null) =
    """{"title":"$title","author_name":["$author"],"editions":{"docs":[{"title":"$title","isbn":[${isbn?.let { "\"$it\"" }.orEmpty()}]}]}}"""

private fun googleVolume(title: String, author: String, isbn: String, more: String = "") =
    """{"id":"g$isbn","volumeInfo":{"title":"$title","authors":["$author"],
        "industryIdentifiers":[{"type":"ISBN_13","identifier":"$isbn"}]$more}}"""

private suspend fun HttpResponse.results() = json().getValue("results").jsonArray.map { it.jsonObject }

private fun JsonObject.detail(name: String) = getValue("details").jsonObject.getValue(name).jsonPrimitive.contentOrNull

/** Title and first author of each result. */
private suspend fun HttpResponse.titles() = results().map {
    it.detail("title") + " / " + it.getValue("details").jsonObject.getValue("authors").jsonArray.first().jsonPrimitive.content
}

class CatalogueSearchTest {
    @Test
    fun `both catalogues are searched and a Book they share is listed once`() {
        val fake = FakeCatalogues(
            OPEN_LIBRARY to answer("""{"docs":[${openLibraryWork("Dune", "Frank Herbert", "9780441013593")}]}"""),
            GOOGLE to answer(
                """{"items":[${googleVolume("Dune", "Frank Herbert", "9780441013593", ""","publisher":"Ace","pageCount":896""")},
                    ${googleVolume("DUNE", "Frank Herbert", "9780450011849")},
                    ${googleVolume("Dune Messiah", "Frank Herbert", "9780593098233")}]}""",
            ),
        )
        bookshelfTest(catalogues = fake.catalogues()) {
            val response = client.owner().search("dune")
            assertEquals("Open Library and Google Books", response.json().getValue("source").jsonPrimitive.content)
            assertEquals(listOf("Dune / Frank Herbert", "Dune Messiah / Frank Herbert"), response.titles())
            // One knows more about the same edition than the other.
            assertEquals("Ace", response.results().first().detail("publisher"))
            assertEquals("896", response.results().first().detail("pageCount"))
        }
    }

    @Test
    fun `Books about a Book come after the Book, and what fits the words comes first`() {
        val works = listOf(
            openLibraryWork("Bernhard Schlink, Der Vorleser", "Manfred Heigenmoser"),
            openLibraryWork("Lektürehilfen Der Vorleser", "Hanns-Peter Reisner"),
            openLibraryWork("Die Prozessdarstellung in Bernhard Schlinks Roman Der Vorleser", "Britta Baier"),
            openLibraryWork("Lukija", "Bernhard Schlink"),
            openLibraryWork("Der Vorleser", "Bernhard Schlink"),
        )
        val fake = FakeCatalogues(OPEN_LIBRARY to answer("""{"docs":$works}"""))
        bookshelfTest(catalogues = fake.catalogues(googleKey = null)) {
            val owner = client.owner()
            assertEquals(
                listOf(
                    "Der Vorleser / Bernhard Schlink",
                    "Lukija / Bernhard Schlink",
                    "Bernhard Schlink, Der Vorleser / Manfred Heigenmoser",
                    "Die Prozessdarstellung in Bernhard Schlinks Roman Der Vorleser / Britta Baier",
                    "Lektürehilfen Der Vorleser / Hanns-Peter Reisner",
                ),
                owner.search("vorleser schlink").titles(),
            )
            // Whoever looks for such a Book finds it.
            assertEquals("Lektürehilfen Der Vorleser / Hanns-Peter Reisner", owner.search("lekturehilfen vorleser").titles().first())
        }
    }

    @Test
    fun `a life of an author is not taken for a Book about a Book`() {
        val works = listOf(openLibraryWork("Steve Jobs", "Walter Isaacson"), openLibraryWork("Letters", "Steve Jobs"))
        bookshelfTest(catalogues = FakeCatalogues(OPEN_LIBRARY to answer("""{"docs":$works}""")).catalogues(googleKey = null)) {
            assertEquals("Steve Jobs / Walter Isaacson", client.owner().search("Steve Jobs").titles().first())
        }
    }

    @Test
    fun `a Book whose title has the whole title of another is about it`() {
        val works = listOf(
            openLibraryWork("Harry Potter und der Stein der Weisen", "J. K. Rowling"),
            openLibraryWork("Märchen in Harry Potter und der Stein der Weisen", "Paul Kuhn"),
            openLibraryWork("Harry Potter und der Stein der Weisen: Schmuckausgabe", "J. K. Rowling"),
            // Not what was looked for, although its title is in all the others.
            openLibraryWork("Der Stein der Weisen", "Wolfgang Pichler"),
        )
        bookshelfTest(catalogues = FakeCatalogues(OPEN_LIBRARY to answer("""{"docs":$works}""")).catalogues(googleKey = null)) {
            assertEquals(
                listOf("J. K. Rowling", "J. K. Rowling", "Wolfgang Pichler", "Paul Kuhn"),
                client.owner().search("harry potter stein").titles().map { it.substringAfter(" / ") },
            )
        }
    }

    @Test
    fun `an edition in the language of the browser is preferred, and a strange one is not shown`() {
        val answer = """{"docs":[{"title":"Der Vorleser","author_name":["Bernhard Schlink"],"cover_i":5,
            "editions":{"docs":[{"title":"Chtets","isbn":["9785998500114"],"publisher":["Azbuka"],"language":["rus"],"cover_i":6}]}}]}"""
        val fake = FakeCatalogues(OPEN_LIBRARY to answer(answer))
        bookshelfTest(catalogues = fake.catalogues(googleKey = null)) {
            val owner = client.owner()
            val result = owner.search("vorleser schlink").results().single()
            assertEquals("de", fake.requests.last().url.parameters["lang"])
            assertEquals("Der Vorleser", result.detail("title"))
            for (name in listOf("isbn", "publisher", "language")) assertNull(result.detail(name), name)
            assertEquals("openlibrary:5", result.getValue("cover").jsonPrimitive.content)

            // Whoever reads that language wants it.
            assertEquals("Chtets", owner.search("vorleser schlink", "ru").results().single().detail("title"))
            // An ISBN is that of one edition in any case.
            assertEquals("Chtets", owner.search("9785998500114").results().single().detail("title"))

            for (odd in listOf("*", "xx", "&fields=x")) {
                owner.search("vorleser", odd)
                assertNull(fake.requests.last().url.parameters["lang"], odd)
            }
        }
    }

    @Test
    fun `an edition in another language stays if its title is that of the work`() {
        fun work(edition: String) = """{"title":"Dune Messiah","author_name":["Frank Herbert"],
            "editions":{"docs":[{"title":"$edition","isbn":["9780593098233"],"language":["eng"]}]}}"""
        for ((edition, shown) in mapOf(
            "Dune Messiah" to "Dune Messiah",
            "Dune Messiah (Dune Chronicles, Book 2)" to "Dune Messiah (Dune Chronicles, Book 2)",
            "El Mesias De Dune / Dune Messiah" to "Dune Messiah",
        )) {
            val fake = FakeCatalogues(OPEN_LIBRARY to answer("""{"docs":[${work(edition)}]}"""))
            bookshelfTest(catalogues = fake.catalogues(googleKey = null)) {
                val result = client.owner().search("dune").results().single()
                assertEquals(shown, result.detail("title"))
                assertEquals(if (shown == edition) "9780593098233" else null, result.detail("isbn"), edition)
            }
        }
    }

    @Test
    fun `an ISBN finds that very edition and its number of pages`() {
        val openLibrary: Answer = { request ->
            val isPages = request.url.encodedPath == "/api/books"
            if (isPages) assertEquals("ISBN:9783453317178", request.url.parameters["bibkeys"])
            respond(if (isPages) """{"ISBN:9783453317178":{"title":"Der Wüstenplanet","number_of_pages":800}}""" else DUNE_AT_OPEN_LIBRARY)
        }
        val google = answer("""{"items":[${googleVolume("Something else", "Nobody", "9780593098233")},
            ${googleVolume("Der Wüstenplanet", "Frank Herbert", "9783453317178", ""","pageCount":790""")}]}""")
        bookshelfTest(catalogues = FakeCatalogues(OPEN_LIBRARY to openLibrary, GOOGLE to google).catalogues()) {
            val result = client.owner().search("9783453317178").results().single()
            assertEquals("Der Wüstenplanet", result.detail("title"))
            assertEquals("800", result.detail("pageCount"))
        }
        // Google's number is of the same edition, unlike the median of Open Library.
        bookshelfTest(catalogues = FakeCatalogues(OPEN_LIBRARY to answer(DUNE_AT_OPEN_LIBRARY), GOOGLE to google).catalogues()) {
            assertEquals("790", client.owner().search("9783453317178").results().single().detail("pageCount"))
        }
    }

    @Test
    fun `an ISBN with a typo is pointed out instead of searched for`() {
        val fake = FakeCatalogues()
        bookshelfTest(catalogues = fake.catalogues()) {
            val owner = client.owner()
            for (typed in listOf("9780441013594", "978-0-441-01359-4", "ISBN 0441013598", "978044101359", "97804410135933")) {
                val response = owner.search(typed)
                assertEquals(HttpStatusCode.BadRequest, response.status, typed)
                assertEquals(setOf("q"), response.json().getValue("errors").jsonObject.keys, typed)
            }
            assertEquals(emptyList(), fake.askedHosts)
        }
    }

    @Test
    fun `a result of Open Library describes one edition and when the work first appeared`() {
        val fake = FakeCatalogues(OPEN_LIBRARY to answer(DUNE_AT_OPEN_LIBRARY))
        bookshelfTest(catalogues = fake.catalogues(googleKey = null)) {
            assertEquals(found(DUNE_FROM_OPEN_LIBRARY, "Open Library"), client.owner().search("Dune").json())

            val request = fake.requests.single()
            assertEquals("https", request.url.protocol.name)
            assertEquals("Bookshelf", request.headers[HttpHeaders.UserAgent])
            // Without the key of the work, Open Library leaves out its editions.
            assertTrue("key" in request.url.parameters["fields"].orEmpty().split(","))
        }
    }

    @Test
    fun `an ISBN is recognised however it is written, and anything else is plain words`() {
        val fake = FakeCatalogues(OPEN_LIBRARY to answer(NOTHING_AT_OPEN_LIBRARY), GOOGLE to answer(NOTHING_AT_GOOGLE))
        bookshelfTest(catalogues = fake.catalogues()) {
            val owner = client.owner()
            for ((typed, asked) in mapOf(
                "ISBN 0-441-01359-7" to "isbn:9780441013593",
                "9780441013593" to "isbn:9780441013593",
                "Catch-22: a NOVEL (title:*)" to "catch 22 a novel title",
                "Schuld & Sühne" to "schuld sühne",
            )) {
                fake.requests.clear()
                owner.search(typed)
                assertEquals(listOf(asked, asked), fake.requests.mapNotNull { it.url.parameters["q"] }, typed)
            }
        }
    }

    @Test
    fun `what only Google Books finds is a result as well`() {
        val fake = FakeCatalogues(OPEN_LIBRARY to answer(NOTHING_AT_OPEN_LIBRARY), GOOGLE to answer(DUNE_AT_GOOGLE))
        bookshelfTest(catalogues = fake.catalogues()) {
            // The date Google knows is that of the edition, so the year of first publication stays empty.
            assertEquals(found(DUNE_FROM_GOOGLE, "Google Books"), client.owner().search("Dune").json())
            assertEquals(setOf(OPEN_LIBRARY, GOOGLE), fake.askedHosts.toSet())
            val (toGoogle, others) = fake.requests.partition { it.url.host == GOOGLE }
            assertEquals(GOOGLE_KEY, toGoogle.single().headers["X-Goog-Api-Key"])
            assertFalse(GOOGLE_KEY in toGoogle.single().url.toString())
            assertFalse(others.any { GOOGLE_KEY in it.headers.toString() })
        }
    }

    @Test
    fun `Google Books is enough when Open Library fails in any way`() {
        val failures = mapOf<String, Answer>(
            "error" to answer("", HttpStatusCode.InternalServerError),
            "redirect" to redirect("https://elsewhere.example/"),
            "no JSON" to answer("<html>Down for maintenance</html>"),
            "other JSON" to answer("""{"error":"busy"}"""),
            "a list" to answer("[]"),
            "no connection" to { throw IOException("refused") },
            "no answer in time" to { awaitCancellation() },
        )
        for ((name, failure) in failures) {
            val fake = FakeCatalogues(OPEN_LIBRARY to failure, GOOGLE to answer(DUNE_AT_GOOGLE))
            bookshelfTest(catalogues = fake.catalogues(timeout = 300.milliseconds)) {
                assertEquals(found(DUNE_FROM_GOOGLE, "Google Books", incomplete = true), client.owner().search("Dune").json(), name)
            }
        }
    }

    @Test
    fun `finding nothing differs from reaching nobody`() {
        val down = answer("", HttpStatusCode.ServiceUnavailable)
        val nothingThere = answer(NOTHING_AT_OPEN_LIBRARY)
        fun search(openLibrary: Answer, google: Answer, key: String? = GOOGLE_KEY, check: suspend (HttpResponse) -> Unit) =
            bookshelfTest(catalogues = FakeCatalogues(OPEN_LIBRARY to openLibrary, GOOGLE to google).catalogues(key)) {
                check(client.owner().search("Dune"))
            }

        search(nothingThere, answer(NOTHING_AT_GOOGLE)) { assertEquals(nothing(), it.json()) }
        search(nothingThere, down) { assertEquals(nothing(incomplete = true), it.json()) }
        search(down, answer(NOTHING_AT_GOOGLE)) { assertEquals(nothing(incomplete = true), it.json()) }
        search(down, down) {
            assertEquals(HttpStatusCode.ServiceUnavailable, it.status)
            assertEquals("", it.bodyAsText())
        }
        search(down, down, key = null) { assertEquals(HttpStatusCode.ServiceUnavailable, it.status) }
    }

    @Test
    fun `without a key Google Books is never asked`() {
        val fake = FakeCatalogues(OPEN_LIBRARY to answer(NOTHING_AT_OPEN_LIBRARY))
        bookshelfTest(catalogues = fake.catalogues(googleKey = null)) {
            val owner = client.owner()
            assertEquals(nothing(), owner.search("Dune").json())
            assertEquals(HttpStatusCode.NotFound, owner.get("/api/catalogue/covers/google:B1hSG45JCX4C").status)
            assertEquals(listOf(OPEN_LIBRARY), fake.askedHosts)
        }
    }

    @Test
    fun `what a catalogue gets wrong is left out`() {
        val answer = """{"docs":[
            "nonsense",
            {"author_name":["Nobody"]},
            {"title":"Odd","author_name":"Solo Author","first_publish_year":3000,"number_of_pages_median":0,"cover_i":-1,
             "isbn":["123"],"publisher":[],"language":["mul"],"editions":[]},
            {"title":"Mixed","first_publish_year":"soon","isbn":["9780441013593","9783453317178"],"publisher":["Ace","Heyne"],
             "language":["eng","ger"],"cover_i":5}
        ]}"""
        bookshelfTest(catalogues = FakeCatalogues(OPEN_LIBRARY to answer(answer)).catalogues(googleKey = null)) {
            val results = client.owner().search("odd").json().getValue("results").jsonArray
            val nothingElse = """"isbn":null,"firstPublished":null,"publisher":null,"language":null,"pageCount":null}"""
            assertEquals(
                Json.parseToJsonElement(
                    """[{"details":{"title":"Odd","authors":["Solo Author"],$nothingElse,"cover":null},
                        {"details":{"title":"Mixed","authors":[],$nothingElse,"cover":"openlibrary:5"}]""",
                ),
                results,
            )
        }
    }

    @Test
    fun `a search needs something to look for`() {
        val fake = FakeCatalogues()
        bookshelfTest(catalogues = fake.catalogues()) {
            val owner = client.owner()
            for (query in listOf("", "  ", "a".repeat(201))) {
                val response = owner.search(query)
                assertEquals(HttpStatusCode.BadRequest, response.status)
                assertEquals(setOf("q"), response.json().getValue("errors").jsonObject.keys)
            }
            assertEquals(nothing(), owner.search("?!").json())
        }
    }

    @Test
    fun `a Visitor cannot use the catalogues`() {
        val fake = FakeCatalogues()
        bookshelfTest(catalogues = fake.catalogues()) {
            for (path in listOf("search?q=dune", "search", "covers/openlibrary:77")) {
                assertEquals(HttpStatusCode.Unauthorized, client.get("/api/catalogue/$path").status, path)
            }
            assertEquals(emptyList(), fake.askedHosts)
        }
    }

    @Test
    fun `the key for Google Books is optional`() {
        fun key(value: String?) = Config.from(
            mapOf("BOOKSHELF_PASSWORD_HASH" to testConfig(Path.of("unused")).passwordHash) +
                listOfNotNull(value?.let { "BOOKSHELF_GOOGLE_BOOKS_KEY" to it }),
        ).googleBooksKey

        assertNull(key(null))
        assertNull(key(" "))
        assertEquals("abc", key("abc"))
    }
}
