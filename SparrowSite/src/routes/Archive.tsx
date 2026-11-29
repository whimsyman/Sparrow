import { Link, useParams } from 'react-router'
import Markdown from 'react-markdown'
import { DocumentFrame } from '../components/chrome/DocumentFrame'
import { Stamp } from '../components/chrome/Stamp'
import { Empty, ErrorNotice, Loading, Notice, PageHeader } from '../components/ui'
import { useArchive, useArchiveDocument } from '../data/queries'
import { zulu } from '../lib/format'

export function Archive() {
  const { data, isLoading, error } = useArchive()

  return (
    <>
      <PageHeader index="04" title="Archive" sub="Standing orders, founding records and procedure. Listings are filtered to your tier." />
      {isLoading ? (
        <Loading />
      ) : error ? (
        <ErrorNotice error={error} />
      ) : !data?.length ? (
        <Empty>No records at your clearance</Empty>
      ) : (
        <div className="panel overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Control no.</th>
                <th>Title</th>
                <th>Minimum tier</th>
                <th>Dated</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.id}>
                  <td className="font-mono text-[12px] text-ink-2 whitespace-nowrap">{d.control_no}</td>
                  <td>
                    <Link to={`/archive/${d.id}`} className="text-ink hover:underline underline-offset-4 decoration-rule-strong">
                      {d.title}
                    </Link>
                  </td>
                  <td>
                    <Stamp tone={d.min_tier === 'archon' ? 'alert' : d.min_tier === 'handler' ? 'caution' : 'neutral'}>{d.min_tier}</Stamp>
                  </td>
                  <td className="font-mono text-[11.5px] text-ink-3">{zulu(d.created_at, false)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

export function ArchiveDocumentView() {
  const { id = '' } = useParams()
  const { data: d, isLoading, error } = useArchiveDocument(id)

  if (isLoading) return <Loading />
  if (error) return <ErrorNotice error={error} />
  if (!d) return <Notice tone="alert">RECORD NOT FOUND, OR ABOVE YOUR CLEARANCE.</Notice>

  return (
    <div className="space-y-6 max-w-[860px]">
      <Link to="/archive" className="font-mono text-[11px] tracking-[0.14em] uppercase text-ink-3 hover:text-ink-2">
        ← Archive
      </Link>
      <DocumentFrame
        controlNo={d.control_no}
        caveat={`RECORDS // ${d.min_tier.toUpperCase()}+`}
        title={d.title}
        meta={<span className="font-mono text-[12px]">Dated {zulu(d.created_at, false)}</span>}
      >
        <div className="prose-doc">
          <Markdown>{d.body}</Markdown>
        </div>
      </DocumentFrame>
    </div>
  )
}
