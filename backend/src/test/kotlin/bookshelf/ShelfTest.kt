package bookshelf

import io.ktor.client.request.get
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpStatusCode
import kotlin.test.Test
import kotlin.test.assertEquals

class ShelfTest {
    @Test
    fun `a Visitor sees an empty shelf without logging in`() = bookshelfTest {
        val response = client.get("/api/shelf")

        assertEquals(HttpStatusCode.OK, response.status)
        assertEquals("""{"books":[]}""", response.bodyAsText())
    }
}
