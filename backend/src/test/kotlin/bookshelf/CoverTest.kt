package bookshelf

import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.statement.readRawBytes
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.awaitCancellation
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import java.sql.DriverManager
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.time.Duration.Companion.milliseconds

private const val COVERS = "covers.openlibrary.org"
private const val DUNE = """{"title":"Dune","authors":["Frank Herbert"]}"""
private const val WITH_COVER = "?cover=openlibrary:77"

private val png = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A) + ByteArray(20)
private val webp = "RIFF1234WEBPVP8 ".toByteArray() + ByteArray(20)

class CoverTest {
    @Test
    fun `the cover of an added Book is kept and shown to everyone`() {
        val fake = FakeCatalogues(COVERS to image(JPEG))
        bookshelfTest(catalogues = fake.catalogues()) {
            val owner = client.owner()
            val plain = owner.add("""{"title":"Emma"}""").id()
            val added = owner.add(DUNE, WITH_COVER)
            assertEquals(HttpStatusCode.Created, added.status)
            assertEquals("true", added.json().getValue("hasCover").toString())
            val id = added.id()

            val cover = client.get("/api/books/$id/cover")
            assertEquals(HttpStatusCode.OK, cover.status)
            assertContentEquals(JPEG, cover.readRawBytes())
            assertEquals("image/jpeg", cover.headers[HttpHeaders.ContentType])
            assertEquals("nosniff", cover.headers["X-Content-Type-Options"])
            assertEquals("public, max-age=86400", cover.headers[HttpHeaders.CacheControl])
            val unchanged = client.get("/api/books/$id/cover") { header(HttpHeaders.IfNoneMatch, cover.headers[HttpHeaders.ETag]!!) }
            assertEquals(HttpStatusCode.NotModified, unchanged.status)

            assertEquals("true", client.owner().get("/api/books/$id").json().getValue("hasCover").toString())
            assertEquals("false", client.owner().get("/api/books/$plain").json().getValue("hasCover").toString())
            assertEquals(
                listOf("true", "false"),
                client.get("/api/shelf").json().getValue("books").jsonArray.map { it.jsonObject.getValue("hasCover").toString() },
            )
            assertEquals(HttpStatusCode.NotFound, client.get("/api/books/$plain/cover").status)
            assertEquals(HttpStatusCode.NotFound, client.get("/api/books/99/cover").status)

            // It was fetched once, from the fixed address.
            val request = fake.requests.single()
            assertEquals("https://covers.openlibrary.org/b/id/77-L.jpg?default=false", request.url.toString())
            assertEquals("Bookshelf", request.headers[HttpHeaders.UserAgent])
        }
    }

    @Test
    fun `the type of a cover is told by its content`() {
        for ((bytes, type) in listOf(JPEG to "image/jpeg", png to "image/png", webp to "image/webp")) {
            bookshelfTest(catalogues = FakeCatalogues(COVERS to image(bytes)).catalogues()) {
                val id = client.owner().add(DUNE, WITH_COVER).id()
                assertEquals(type, client.get("/api/books/$id/cover").headers[HttpHeaders.ContentType])
            }
        }
    }

    @Test
    fun `a cover may be kept on the servers of the Internet Archive`() {
        val fake = FakeCatalogues(
            COVERS to redirect("http://archive.org/download/covers/77-L.jpg?a=b"),
            "archive.org" to redirect("https://ia800404.us.archive.org/77-L.jpg"),
            "ia800404.us.archive.org" to image(JPEG),
        )
        bookshelfTest(catalogues = fake.catalogues()) {
            val id = client.owner().add(DUNE, WITH_COVER).id()
            assertContentEquals(JPEG, client.get("/api/books/$id/cover").readRawBytes())
            assertEquals("https://archive.org/download/covers/77-L.jpg?a=b", fake.requests[1].url.toString())
        }
    }

    @Test
    fun `without a usable cover the Book is saved all the same`() {
        val largest = JPEG + ByteArray(2 * 1024 * 1024 - JPEG.size)
        val covers = mapOf<String, Answer>(
            "missing" to answer("", HttpStatusCode.NotFound),
            "not an image" to image("<html><script>alert(1)</script></html>".toByteArray()),
            "a blank GIF" to image("GIF89a".toByteArray() + ByteArray(37)),
            "empty" to image(ByteArray(0)),
            "too large" to image(largest + 0),
            "too slow" to { awaitCancellation() },
            "elsewhere" to redirect("https://elsewhere.example/77.jpg"),
            "internal" to redirect("http://127.0.0.1:8080/77.jpg"),
            "a lookalike" to redirect("https://notarchive.org/77.jpg"),
            "disguised" to redirect("https://archive.org@elsewhere.example/77.jpg"),
            "another port" to redirect("https://archive.org:8443/77.jpg"),
            "another scheme" to redirect("file:///etc/passwd"),
            "in circles" to redirect("https://covers.openlibrary.org/b/id/77-L.jpg"),
        )
        for ((name, cover) in covers) {
            val fake = FakeCatalogues(COVERS to cover)
            bookshelfTest(catalogues = fake.catalogues(timeout = 100.milliseconds)) {
                val added = client.owner().add(DUNE, WITH_COVER)
                assertEquals(HttpStatusCode.Created, added.status, name)
                assertEquals("false", added.json().getValue("hasCover").toString(), name)
                assertEquals(HttpStatusCode.NotFound, client.get("/api/books/${added.id()}/cover").status, name)
                assertEquals(setOf(COVERS), fake.askedHosts.toSet(), name)
            }
        }
        bookshelfTest(catalogues = FakeCatalogues(COVERS to image(largest)).catalogues()) {
            assertEquals("true", client.owner().add(DUNE, WITH_COVER).json().getValue("hasCover").toString())
        }
    }

    @Test
    fun `only the name of a catalogue's cover is accepted, never an address`() {
        val fake = FakeCatalogues()
        bookshelfTest(catalogues = fake.catalogues()) {
            val owner = client.owner()
            for (cover in listOf(
                "https://elsewhere.example/a.jpg", "openlibrary:", "openlibrary:0", "openlibrary:7/../../x", "openlibrary:7%0A",
                "google:a%26b%3Dc", "google:a/b", "other:1", "",
            )) {
                val added = owner.add(DUNE, "?allowDuplicate=true&cover=$cover")
                assertEquals(HttpStatusCode.Created, added.status, cover)
                assertEquals("false", added.json().getValue("hasCover").toString(), cover)
            }
            assertEquals(emptyList(), fake.askedHosts)
        }
    }

    @Test
    fun `no cover is fetched for a Book that is not saved`() {
        val fake = FakeCatalogues()
        bookshelfTest(catalogues = fake.catalogues()) {
            val owner = client.owner()
            owner.add(DUNE)
            assertEquals(HttpStatusCode.Conflict, owner.add(DUNE, WITH_COVER).status)
            assertEquals(HttpStatusCode.BadRequest, owner.add("""{"title":""}""", WITH_COVER).status)
            assertEquals(HttpStatusCode.Unauthorized, Owner(client, "made-up").add(DUNE, WITH_COVER).status)
            assertEquals(emptyList(), fake.askedHosts)
        }
    }

    @Test
    fun `a cover from Google Books is fetched without the key`() {
        val fake = FakeCatalogues("books.google.com" to image(JPEG))
        bookshelfTest(catalogues = fake.catalogues()) {
            assertEquals("true", client.owner().add(DUNE, "?cover=google:B1hSG45JCX4C").json().getValue("hasCover").toString())
            val request = fake.requests.single()
            assertEquals("B1hSG45JCX4C", request.url.parameters["id"])
            assertEquals(null, request.headers["X-Goog-Api-Key"])
        }
    }

    @Test
    fun `editing keeps the cover, and the Owner can remove it`() {
        bookshelfTest(catalogues = FakeCatalogues(COVERS to image(JPEG)).catalogues()) {
            val owner = client.owner()
            val id = owner.add(DUNE, WITH_COVER).id()
            val other = owner.add("""{"title":"Emma"}""", WITH_COVER).id()

            assertEquals("true", owner.edit(id, """{"title":"Dune Messiah"}""").json().getValue("hasCover").toString())
            assertEquals(HttpStatusCode.OK, client.get("/api/books/$id/cover").status)

            assertEquals(HttpStatusCode.Unauthorized, Owner(client, "made-up").removeCover(id).status)
            assertEquals(HttpStatusCode.NoContent, owner.removeCover(id).status)
            assertEquals(HttpStatusCode.NotFound, owner.removeCover(id).status)
            assertEquals(HttpStatusCode.NotFound, client.get("/api/books/$id/cover").status)
            assertEquals("false", client.owner().get("/api/books/$id").json().getValue("hasCover").toString())
            assertEquals(HttpStatusCode.OK, client.get("/api/books/$other/cover").status)
        }
    }

    @Test
    fun `a removed Book leaves no cover behind`() {
        lateinit var file: String
        bookshelfTest(
            catalogues = FakeCatalogues(COVERS to image(JPEG)).catalogues(),
            configure = { this.also { file = it.database.toString() } },
        ) {
            val owner = client.owner()
            val id = owner.add(DUNE, WITH_COVER).id()
            owner.add("""{"title":"Emma"}""", WITH_COVER)
            owner.remove(id)

            assertEquals(HttpStatusCode.NotFound, client.get("/api/books/$id/cover").status)
            DriverManager.getConnection("jdbc:sqlite:$file").use {
                val count = it.createStatement().executeQuery("SELECT count(*) FROM book_cover")
                assertEquals(1, count.getInt(1))
            }
        }
    }

    @Test
    fun `the Owner sees the covers of results through the server`() {
        val fake = FakeCatalogues(COVERS to image(JPEG))
        bookshelfTest(catalogues = fake.catalogues()) {
            val cover = client.owner().get("/api/catalogue/covers/openlibrary:77")
            assertContentEquals(JPEG, cover.readRawBytes())
            assertEquals("nosniff", cover.headers["X-Content-Type-Options"])
            assertEquals("private, max-age=86400", cover.headers[HttpHeaders.CacheControl])
            assertEquals("/b/id/77-M.jpg", fake.requests.single().url.encodedPath)
        }
    }
}
