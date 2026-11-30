import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { DocumentQuery } from '../lib/types'
import { useOperative } from '../auth/AuthProvider'
import { api } from './backend'

export function useDirectives() {
  const me = useOperative()
  return useQuery({ queryKey: ['directives'], queryFn: () => api.listDirectives(me) })
}

export function useDirective(id: string) {
  const me = useOperative()
  return useQuery({ queryKey: ['directive', id], queryFn: () => api.getDirective(me, id) })
}

export function useSubjects() {
  return useQuery({ queryKey: ['subjects'], queryFn: () => api.listSubjects() })
}

export function useSubject(id: string) {
  const me = useOperative()
  return useQuery({ queryKey: ['subject', id], queryFn: () => api.getSubject(me, id) })
}

export function useTransmissions() {
  return useQuery({ queryKey: ['transmissions'], queryFn: () => api.listTransmissions(), refetchInterval: 120_000 })
}

export function useContacts() {
  return useQuery({ queryKey: ['contacts'], queryFn: () => api.contacts() })
}

export function useDocumentSearch(q: DocumentQuery) {
  return useQuery({ queryKey: ['archive', 'search', q], queryFn: () => api.searchDocuments(q), placeholderData: keepPreviousData })
}

export function useRevisions(id: string, enabled: boolean) {
  return useQuery({ queryKey: ['archive', 'revisions', id], queryFn: () => api.listRevisions(id), enabled })
}

export function useArchiveDocument(id: string) {
  return useQuery({ queryKey: ['archive', id], queryFn: () => api.getArchiveDocument(id) })
}

export function useRegistry(enabled = true) {
  const me = useOperative()
  return useQuery({ queryKey: ['registry'], queryFn: () => api.registry(me), enabled })
}

export function useAudit() {
  return useQuery({ queryKey: ['audit'], queryFn: () => api.listAudit(), refetchInterval: 120_000 })
}

/** Mutation that refreshes the given query keys afterwards. */
export function useAction<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>, invalidate: string[][]) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSettled: () => Promise.all(invalidate.map((queryKey) => qc.invalidateQueries({ queryKey }))),
  })
}
