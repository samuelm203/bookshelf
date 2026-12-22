package bookshelf

import kotlin.test.Test
import kotlin.test.assertEquals

class ShelfOrderTest {
    private fun assertOrder(vararg expected: Pair<String, String?>) = bookshelfTest {
        val owner = client.owner()
        for ((title, language) in expected.reversed()) {
            owner.add("""{"title":"$title","language":${language?.let { "\"$it\"" }}}""")
        }
        assertEquals(expected.map { it.first }, client.shelfTitles())
    }

    @Test
    fun `English and German articles do not count`() =
        assertOrder("Emma" to "en", "The Hobbit" to "en", "Middlemarch" to "en", "Der Prozess" to "de", "A Room of One's Own" to null)

    @Test
    fun `umlauts and case sort like their plain letters`() =
        assertOrder("Ab jetzt" to "de", "Ähnlichkeit" to "de", "animal Farm" to "en", "Zebra" to "de")

    @Test
    fun `a word is only an article in its own language`() =
        assertOrder("Die Hard" to "en", "Emma" to "en", "Die Verwandlung" to "de")

    @Test
    fun `a title that is just an article keeps its place`() =
        assertOrder("Das" to "de", "Emma" to "en", "The" to "en")
}
