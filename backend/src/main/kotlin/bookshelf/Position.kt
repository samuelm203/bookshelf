package bookshelf

/** How far the reader got, as a page or a percentage. */
data class Position(val page: Int?, val percentage: Int?) {
    /**
     * Fills in the other of the two, if the page count is known. A page is rounded down to a percentage, so that only
     * the last page is 100 %. A page count that was corrected since the entry never gives more than 100 % or its last page.
     */
    fun converted(pageCount: Int?): Position = when {
        pageCount == null -> this
        page != null -> minOf(page, pageCount).let { copy(page = it, percentage = (it * 100L / pageCount).toInt()) }
        else -> copy(page = percentage?.let { ((it.toLong() * pageCount + 50) / 100).toInt() })
    }
}
