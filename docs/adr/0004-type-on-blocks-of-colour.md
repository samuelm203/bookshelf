# Big type on blocks of colour

Bookshelf had a pond with koi behind its pages and a pixel font, like samuelming.ch at the time. That site has since
replaced its pond with big type on blocks of colour, so the maintainer wanted Bookshelf and Filmreel to follow
(2027-01-01). He chose the calm grid of covers from a draft with two arrangements of the shelf.

- **The name stands on its side** next to the shelf, like the spine of a book, and above it on phones. It is set as the
  block of Bookshelf on samuelming.ch, so a visitor from there recognises it.
- **Every page is made of blocks without gaps**, in the four tones of the scheme. The last one grows to fill the screen.
- **The shelf starts and ends with a block in the accent tone**: what is being read now, and BACK for who came from
  samuelming.ch. Each block is as high as what is in it needs.
- **There is one font, Martian Mono**, in big and small and nothing in between. Text is lowercase, except quotes and what
  is typed into a field.
- **The Yearly Goal is a block that fills itself.**
- **The blocks of a new page glide in**, as on samuelming.ch, but not for who prefers less motion. View transitions of the
  browser were not used, for the reasons in ADR-0003 of that site.
- **The first sentence says whose shelf it is.** The name leads to the start of samuelming.ch, also for who did not come from
  there. BACK still leads to the projects.
- **Nothing jumps while the shelf loads.** An empty block keeps its room, and what is being read now comes together with the
  books. The font loads early, because lines that break anew would move everything below them.
- **The first visit gets a random scheme**, which then stays until another one is chosen.

Consequences:

- Nothing is drawn on a canvas any more, and visitors load one font instead of two.
- The outlines of the name and of BACK come from the big words of samuelming.ch and are copied in `outlines.ts`.
- The blocks are marked with `data-block`. Without it, a block does not glide.
- `Glide.tsx`, `index.css` and the shared components are copied to Filmreel, so a fix may have to be made in both.
- A new tone needs `--surface` and `--ink`, which buttons swap.
