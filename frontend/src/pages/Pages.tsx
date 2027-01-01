import type { QueryClient } from '@tanstack/react-query'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { Glide } from '@/components/Glide'
import { AddBookPage, EditBookPage } from '@/pages/BookFormPage'
import { BookPage } from '@/pages/BookPage'
import { LoginPage } from '@/pages/LoginPage'
import { ManyBooksPage } from '@/pages/ManyBooksPage'
import { NotesAndQuotesPage } from '@/pages/NotesAndQuotesPage'
import { ShelfPage } from '@/pages/ShelfPage'
import { StatisticsPage } from '@/pages/StatisticsPage'
import { WaitingPage } from '@/pages/WaitingPage'

/** Which page belongs to which address. */
export function Pages({ queryClient }: { queryClient: QueryClient }) {
  const { pathname } = useLocation()
  return (
    <Glide pathname={pathname} queryClient={queryClient}>
      <Routes>
        <Route path="/" element={<ShelfPage />} />
        <Route path="/books/new" element={<AddBookPage />} />
        <Route path="/books/new/many" element={<ManyBooksPage />} />
        <Route path="/books/:id" element={<BookPage />} />
        <Route path="/books/:id/edit" element={<EditBookPage />} />
        <Route path="/statistics" element={<StatisticsPage />} />
        <Route path="/notes-and-quotes" element={<NotesAndQuotesPage />} />
        <Route path="/waiting" element={<WaitingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Glide>
  )
}
