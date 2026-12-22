package bookshelf

import io.ktor.client.engine.mock.MockEngine
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset

const val PASSWORD = "correct horse battery staple"

private val passwordHash = hashPassword(PASSWORD)

class TestClock(private var now: Instant = Instant.parse("2026-01-01T12:00:00Z")) : Clock() {
    override fun instant() = now
    override fun getZone() = ZoneOffset.UTC
    override fun withZone(zone: java.time.ZoneId) = this
    fun advance(by: Duration) { now += by }
}

fun testConfig(directory: Path) = Config(
    database = directory.resolve("data/bookshelf.db"),
    passwordHash = passwordHash,
)

/** Runs the real app against a temporary SQLite database. */
fun bookshelfTest(
    clock: Clock = TestClock(),
    catalogues: Catalogues = Catalogues(MockEngine { error("This test has no catalogues.") }, googleKey = null),
    configure: Config.(Path) -> Config = { this },
    block: suspend ApplicationTestBuilder.() -> Unit,
) {
    val directory = Files.createTempDirectory("bookshelf")
    try {
        testApplication {
            application { bookshelf(testConfig(directory).configure(directory), clock, catalogues) }
            block()
        }
    } finally {
        directory.toFile().deleteRecursively()
    }
}
