import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { RequireGranted, RequireTier } from './auth/guards'
import { Shell } from './components/Shell'
import { Loading } from './components/ui'
import { Terminal } from './routes/Terminal'

// Sign-in is in the main bundle; every section loads when first opened.
const named = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] })))

const Archive = named(() => import('./routes/Archive'), 'Archive')
const ArchiveDocumentView = named(() => import('./routes/Archive'), 'ArchiveDocumentView')
const Command = named(() => import('./routes/Command'), 'Command')
const Console = named(() => import('./routes/Console'), 'Console')
const Desk = named(() => import('./routes/Desk'), 'Desk')
const DirectiveFile = named(() => import('./routes/DirectiveFile'), 'DirectiveFile')
const Directives = named(() => import('./routes/Directives'), 'Directives')
const Registry = named(() => import('./routes/Registry'), 'Registry')
const SubjectDossier = named(() => import('./routes/SubjectDossier'), 'SubjectDossier')
const Transmissions = named(() => import('./routes/Transmissions'), 'Transmissions')

const page = (el: React.ReactNode) => <Suspense fallback={<Loading />}>{el}</Suspense>

export function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
      <Routes>
        <Route path="/" element={<Terminal />} />
        <Route
          element={
            <RequireGranted>
              <Shell />
            </RequireGranted>
          }
        >
          <Route path="/desk" element={page(<Desk />)} />
          <Route path="/directives" element={page(<Directives />)} />
          <Route path="/directives/:id" element={page(<DirectiveFile />)} />
          <Route path="/subjects/:id" element={page(<SubjectDossier />)} />
          <Route path="/transmissions" element={page(<Transmissions />)} />
          <Route path="/archive" element={page(<Archive />)} />
          <Route path="/archive/:id" element={page(<ArchiveDocumentView />)} />
          <Route path="/console" element={page(<Console />)} />
          <Route
            path="/registry"
            element={
              <RequireTier min="handler">
                {page(<Registry />)}
              </RequireTier>
            }
          />
          <Route
            path="/command"
            element={
              <RequireTier min="archon">
                {page(<Command />)}
              </RequireTier>
            }
          />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
