import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { RequireGranted, RequireTier } from './auth/guards'
import { Shell } from './components/Shell'
import { Archive, ArchiveDocumentView } from './routes/Archive'
import { Command } from './routes/Command'
import { Console } from './routes/Console'
import { Desk } from './routes/Desk'
import { DirectiveFile } from './routes/DirectiveFile'
import { Directives } from './routes/Directives'
import { Registry } from './routes/Registry'
import { SubjectDossier } from './routes/SubjectDossier'
import { Terminal } from './routes/Terminal'
import { Transmissions } from './routes/Transmissions'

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
          <Route path="/desk" element={<Desk />} />
          <Route path="/directives" element={<Directives />} />
          <Route path="/directives/:id" element={<DirectiveFile />} />
          <Route path="/subjects/:id" element={<SubjectDossier />} />
          <Route path="/transmissions" element={<Transmissions />} />
          <Route path="/archive" element={<Archive />} />
          <Route path="/archive/:id" element={<ArchiveDocumentView />} />
          <Route path="/console" element={<Console />} />
          <Route
            path="/registry"
            element={
              <RequireTier min="handler">
                <Registry />
              </RequireTier>
            }
          />
          <Route
            path="/command"
            element={
              <RequireTier min="archon">
                <Command />
              </RequireTier>
            }
          />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
