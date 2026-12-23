package bookshelf

import org.jetbrains.exposed.v1.core.Table
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.jdbc.Database
import org.jetbrains.exposed.v1.jdbc.deleteWhere
import org.jetbrains.exposed.v1.jdbc.selectAll
import org.jetbrains.exposed.v1.jdbc.upsert
import java.time.LocalDate

/** A Yearly Goal: how many Reads the Owner wants to finish in one year. */
data class Goal(val year: Int, val books: Int) {
    /**
     * How many Reads the Owner is ahead of an even pace, or behind it if negative. Null for any year but the current
     * one. Today is not over yet, so it does not count as gone.
     */
    fun ahead(finished: Int, today: LocalDate): Int? =
        if (year == today.year) finished - books * (today.dayOfYear - 1) / today.lengthOfYear() else null
}

private object GoalRows : Table("yearly_goal") {
    val year = integer("year")
    val books = integer("books")
    override val primaryKey = PrimaryKey(year)
}

class GoalStore(private val database: Database) {
    /** Newest first. */
    suspend fun all(): List<Goal> = database.query {
        GoalRows.selectAll().map { Goal(it[GoalRows.year], it[GoalRows.books]) }.sortedByDescending { it.year }
    }

    /** Sets the goal of a year, or changes it. */
    suspend fun set(goal: Goal) {
        database.query {
            GoalRows.upsert {
                it[year] = goal.year
                it[books] = goal.books
            }
        }
    }

    /** Returns whether the year had a goal. */
    suspend fun remove(year: Int): Boolean = database.query { GoalRows.deleteWhere { GoalRows.year eq year } > 0 }
}
