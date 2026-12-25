package bookshelf

import io.ktor.client.engine.java.Java
import io.ktor.http.HttpStatusCode
import io.ktor.serialization.kotlinx.json.json
import io.ktor.server.application.Application
import io.ktor.server.application.ApplicationStopped
import io.ktor.server.application.install
import io.ktor.server.http.content.staticFiles
import io.ktor.server.plugins.bodylimit.RequestBodyLimit
import io.ktor.server.plugins.contentnegotiation.ContentNegotiation
import io.ktor.server.response.respond
import io.ktor.server.response.respondText
import io.ktor.server.routing.get
import io.ktor.server.routing.route
import io.ktor.server.routing.routing
import java.time.Clock

fun Application.bookshelf(
    config: Config,
    clock: Clock = Clock.systemUTC(),
    catalogues: Catalogues = Catalogues(Java.create(), config.googleBooksKey),
) {
    monitor.subscribe(ApplicationStopped) { catalogues.close() }
    val database = openDatabase(config.database)
    val sessions = Sessions(database, clock, config.passwordHash)
    val books = BookStore(database)
    val reads = ReadStore(database)
    val covers = CoverStore(database)

    install(securityHeaders(config.frontend))
    install(ContentNegotiation) { json() }
    install(RequestBodyLimit) { bodyLimit { 1024 * 1024 } }

    routing {
        get("/health") {
            // Everyone may ask, so the answer does not say what is wrong.
            if (database.isUsable()) call.respondText("ok") else call.respond(HttpStatusCode.ServiceUnavailable)
        }

        route("/api") {
            install(ownerWrites(sessions))
            login(config, sessions, LoginLimit(clock))
            val quotes = QuoteStore(database)
            books(books, reads, covers, quotes, catalogues, sessions, clock)
            entries(books, reads, covers, catalogues, clock)
            reads(books, reads, sessions, clock)
            val readingSessions = ReadingSessionStore(database)
            readingSessions(readingSessions, sessions, clock)
            timer(TimerStore(database, books), sessions, clock)
            goals(GoalStore(database), reads, sessions, clock)
            statistics(books, reads, readingSessions, sessions, clock)
            covers(covers)
            catalogueSearch(catalogues, sessions, clock)
            val notes = NoteStore(database)
            notes(notes, sessions, clock)
            quotes(quotes, sessions, clock)
            allTexts(books, notes, quotes, sessions)
            // Without this, the frontend below would answer unknown API paths.
            route("{...}") { handle { call.respond(HttpStatusCode.NotFound) } }
        }

        config.frontend?.let { directory ->
            // The frontend has its own routes such as /login, so unknown paths load it too.
            staticFiles("/", directory.toFile()) { default("index.html") }
        }
    }
}
