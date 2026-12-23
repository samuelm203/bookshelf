import { useState } from 'react'
import { Tabs } from 'radix-ui'
import { cn } from 'cn'
import { Notes, Quotes } from '@/components/NotesAndQuotes'
import { Reads } from '@/components/Reads'

/** The right page of a Book, with ribbons to turn to its Reads, Notes and Quotes. */
export function BookTabs({ bookId, title }: { bookId: number; title: string }) {
  // The first page is there from the beginning, only later ones are turned.
  const [hasTurned, setHasTurned] = useState(false)
  const pages = [
    { name: 'Reads', content: <Reads bookId={bookId} title={title} /> },
    { name: 'Notes', content: <Notes bookId={bookId} /> },
    { name: 'Quotes', content: <Quotes bookId={bookId} /> },
  ]
  return (
    <Tabs.Root defaultValue="Reads" onValueChange={() => setHasTurned(true)}>
      <Tabs.List aria-label="About this book" className="flex items-start gap-2">
        {pages.map(({ name }) => (
          <Tabs.Trigger
            key={name}
            value={name}
            className="surface-soft font-heading data-[state=active]:surface-vivid min-h-13 px-3.5 pt-3 pb-3 text-2xl leading-none font-bold data-[state=active]:pb-6 sm:px-4.5"
          >
            {name}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      {pages.map(({ name, content }) => (
        // All of them stay, so that nothing typed is lost when turning to another one.
        <Tabs.Content
          key={name}
          value={name}
          forceMount
          className={cn('mt-7 data-[state=inactive]:hidden', hasTurned && 'turned-page')}
        >
          {content}
        </Tabs.Content>
      ))}
    </Tabs.Root>
  )
}
