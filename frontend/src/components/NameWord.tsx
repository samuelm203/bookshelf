import { Word } from '@/components/Word'

/** The name of the site as on samuelming.ch: on its side, like the spine of a book. Above narrow pages it lies. */
export function NameWord() {
  return (
    <>
      <Word word="bookshelf" className="h-full min-[900px]:hidden" />
      <Word word="bookshelf" transform="translate(0 1000) rotate(-90)" className="hidden h-full min-[900px]:block" />
    </>
  )
}
