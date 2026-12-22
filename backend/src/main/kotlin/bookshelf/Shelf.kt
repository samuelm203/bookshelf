package bookshelf

import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.get
import kotlinx.serialization.Serializable
import org.jetbrains.exposed.v1.jdbc.Database
import org.jetbrains.exposed.v1.jdbc.selectAll

@Serializable
data class Shelf(val books: List<Book>)

@Serializable
data class Book(val id: Long, val title: String)

fun Route.shelf(database: Database) {
    get("/shelf") {
        call.respond(database.query {
            Shelf(Books.selectAll().orderBy(Books.title).map { Book(it[Books.id], it[Books.title]) })
        })
    }
}
