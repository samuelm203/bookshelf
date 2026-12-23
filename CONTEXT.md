# bookshelf

A personal website on which one person tracks the books they read, and which others can look at.

## Language

**Book**:
A work on the shelf, listed once no matter how often it is read.
_Avoid_: Read, title, entry

**Read**:
One pass through a Book, which is in progress, paused or finished. Reading a Book again is a new Read; a Read given up for good is deleted, not kept as abandoned.
_Avoid_: Reading, book status

**Reading Session**:
A single sitting within a Read, recorded with its date, how far the reader got and, if known, how long it took. A sitting past midnight belongs to the day it began.
_Avoid_: Progress update, log entry

**Timer**:
The clock that runs while the Owner reads and becomes a Reading Session when stopped. At most one runs at a time.
_Avoid_: Stopwatch, tracker

**Want to Read**:
A Book on the shelf that has no Read yet.
_Avoid_: Wishlist, backlog, to-read

**Rating**:
The Owner's stars for a finished Read. A Book shows the Rating of its most recently finished Read.
_Avoid_: Score, review

**Streak**:
A run of consecutive days that each have at least one Reading Session.
_Avoid_: Chain, daily goal

**Yearly Goal**:
How many Reads the Owner wants to finish in one calendar year. Each year has its own.
_Avoid_: Challenge, target

**Note**:
The Owner's own thought about a Book, belonging to the Book rather than to one Read.
_Avoid_: Comment, annotation, review

**Quote**:
A passage copied word for word from a Book, belonging to the Book rather than to one Read. It is private until the Owner makes it public.
_Avoid_: Highlight, excerpt

**Owner**:
The one person whose shelf this is and who alone can change it.
_Avoid_: User, admin

**Visitor**:
Anyone looking at the shelf who is not the Owner. Visitors see the cover, title and authors of every Book, which Books are being read right now, and a few of the public Quotes. Nothing else tells them whether a Book is finished, paused or a Want to Read.
_Avoid_: Guest, reader
