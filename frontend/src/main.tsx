import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import './index.css'
import { arrive } from '@/arrival'
import { ScrollToTop } from '@/components/ScrollToTop'
import { WithTimer } from '@/components/TimerBar'
import { keepOnDevice } from '@/lib/device-copy'
import { whenLoggedOutElsewhere } from '@/lib/logout'
import { AddBookPage, EditBookPage } from '@/pages/BookFormPage'
import { BookPage } from '@/pages/BookPage'
import { LoginPage } from '@/pages/LoginPage'
import { ManyBooksPage } from '@/pages/ManyBooksPage'
import { NotesAndQuotesPage } from '@/pages/NotesAndQuotesPage'
import { ShelfPage } from '@/pages/ShelfPage'
import { StatisticsPage } from '@/pages/StatisticsPage'
import { WaitingPage } from '@/pages/WaitingPage'

const queryClient = new QueryClient({
  defaultOptions: {
    // Being offline should show an error rather than wait silently.
    // That mode turns off reloading once the connection is back, so ask for it.
    queries: { retry: 1, networkMode: 'always', refetchOnReconnect: true },
    mutations: { networkMode: 'always' },
  },
})

void arrive(queryClient)
keepOnDevice(queryClient)

// As after logging out here, nothing private stays.
whenLoggedOutElsewhere(() => void queryClient.resetQueries())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ScrollToTop />
        <WithTimer>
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
        </WithTimer>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
