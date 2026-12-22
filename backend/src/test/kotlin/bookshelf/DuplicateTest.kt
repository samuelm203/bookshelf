package bookshelf

import io.ktor.http.HttpStatusCode
import kotlinx.serialization.json.Json
import kotlin.test.Test
import kotlin.test.assertEquals

private const val DUNE = """{"title":"Dune","authors":["Frank Herbert"],"isbn":"9780306406157"}"""

class DuplicateTest {
    @Test
    fun `adding a Book again warns and names the one on the shelf`() = bookshelfTest {
        val owner = client.owner()
        val id = owner.add(DUNE).id()

        for (again in listOf(
            """{"title":"Dune, new edition","isbn":"0-306-40615-2"}""",
            """{"title":"dune ","authors":["FRANK  herbert"]}""",
        )) {
            val response = owner.add(again)
            assertEquals(HttpStatusCode.Conflict, response.status, again)
            assertEquals(
                Json.parseToJsonElement("""{"duplicates":[{"id":$id,"title":"Dune","authors":["Frank Herbert"]}]}"""),
                response.json(),
            )
        }
        assertEquals(listOf("Dune"), client.shelfTitles())
    }

    @Test
    fun `the Owner can add it anyway`() = bookshelfTest {
        val owner = client.owner()
        owner.add(DUNE)

        assertEquals(HttpStatusCode.Created, owner.add(DUNE, "?allowDuplicate=true").status)
        assertEquals(listOf("Dune", "Dune"), client.shelfTitles())
    }

    @Test
    fun `the same title by someone else is another Book`() = bookshelfTest {
        val owner = client.owner()
        owner.add(DUNE)

        assertEquals(HttpStatusCode.Created, owner.add("""{"title":"Dune","authors":["Someone Else"]}""").status)
    }

    @Test
    fun `without any author the title alone counts`() = bookshelfTest {
        val owner = client.owner()
        owner.add("""{"title":"Beowulf"}""")

        assertEquals(HttpStatusCode.Conflict, owner.add("""{"title":"Beowulf"}""").status)
    }

    @Test
    fun `editing warns about other Books but not about itself`() = bookshelfTest {
        val owner = client.owner()
        owner.add(DUNE)
        val id = owner.add("""{"title":"Emma","authors":["Jane Austen"]}""").id()

        assertEquals(HttpStatusCode.OK, owner.edit(id, """{"title":"Emma","authors":["Jane Austen"],"pageCount":474}""").status)
        assertEquals(HttpStatusCode.Conflict, owner.edit(id, DUNE).status)
        assertEquals(listOf("Dune", "Emma"), client.shelfTitles())
        assertEquals(HttpStatusCode.OK, owner.edit(id, DUNE, "?allowDuplicate=true").status)
    }

    @Test
    fun `editing an unknown Book is not found even if it would be a duplicate`() = bookshelfTest {
        val owner = client.owner()
        owner.add(DUNE)

        assertEquals(HttpStatusCode.NotFound, owner.edit(99, DUNE).status)
    }
}
