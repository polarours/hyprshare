import { useState, useEffect } from 'react'
import { runJson, runAction, pickPath, desktopAvailable } from '../api'
import { PageHeader, Group, Row, StatusBanner, ActionButton } from '../components/ui'

interface CheckResult {
  id: string
  status: string
  severity?: string
  summary: string
  remediation?: string[]
}

interface DoctorReport {
  facts: Record<string, boolean | string | number>
  checks: CheckResult[]
}

const STATUS_ORDER: Record<string, number> = { fail: 0, warn: 1, pass: 2 }

function statusLabel(status: string): { text: string; className: string } {
  switch (status) {
    case 'pass':
      return { text: 'pass', className: 'badge good' }
    case 'warn':
      return { text: 'warn', className: 'badge warn' }
    case 'fail':
      return { text: 'fail', className: 'badge bad' }
    default:
      return { text: status, className: 'badge' }
  }
}

function Diagnostics() {
  const [report, setReport] = useState<DoctorReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [showPassing, setShowPassing] = useState(false)

  const load = async () => {
    setError(null)
    try {
      const data = await runJson<DoctorReport>(['doctor', '--json'], 0)
      setReport(data)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const generateBundle = async () => {
    const target = await pickPath('folder')
    if (!target) return
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      const result = await runAction(['support', 'bundle', '--to', target, '--json'])
      const parsed = safeParse(result)
      const written =
        parsed && typeof parsed === 'object' && 'directory' in parsed
          ? String((parsed as { directory?: string }).directory)
          : target
      setMessage(`Support bundle written to ${written}`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return (
      <div className="loading">
        <div className="spinner" />
        <div>Running diagnostics…</div>
      </div>
    )
  }

  const checks = report?.checks ?? []
  const sorted = [...checks].sort(
    (a, b) => (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9),
  )
  const failing = checks.filter(c => c.status !== 'pass')
  const counts = {
    pass: checks.filter(c => c.status === 'pass').length,
    warn: checks.filter(c => c.status === 'warn').length,
    fail: checks.filter(c => c.status === 'fail').length,
  }
  const facts = report?.facts ?? {}
  const factEntries = Object.entries(facts)

  return (
    <>
      <PageHeader
        eyebrow="Diagnostics"
        title="This machine"
        subtitle="Every check the CLI runs, with the remediation it recommends — the same report `hyprshare doctor` prints."
      />

      {!desktopAvailable() && (
        <StatusBanner kind="message">
          Generating a support bundle needs the desktop app; the report below is read-only here.
        </StatusBanner>
      )}
      {error && <StatusBanner kind="error">{error}</StatusBanner>}
      {message && <StatusBanner kind="message">{message}</StatusBanner>}

      <Group title="Summary" hint="Severity follows the check itself, not a guess.">
        <Row
          icon="check"
          title={`${counts.pass} passing`}
          sub={`${checks.length} checks ran`}
          right={<span className="badge good">{counts.pass}</span>}
        />
        <Row
          icon="alert"
          title={`${counts.warn} warning${counts.warn === 1 ? '' : 's'}`}
          sub={counts.warn === 0 ? 'Nothing degraded.' : 'Degraded, but not blocking.'}
          right={<span className={`badge ${counts.warn > 0 ? 'warn' : ''}`}>{counts.warn}</span>}
        />
        <Row
          icon="stop"
          title={`${counts.fail} failing`}
          sub={counts.fail === 0 ? 'Nothing is broken.' : 'These block a documented feature.'}
          right={<span className={`badge ${counts.fail > 0 ? 'bad' : ''}`}>{counts.fail}</span>}
        />
      </Group>

      <Group
        title={failing.length > 0 ? `Needs attention · ${failing.length}` : 'Needs attention'}
        hint="Only checks that did not pass are listed, with the fix the CLI suggests."
      >
        {failing.length === 0 ? (
          <Row icon="check" title="Everything passed" sub="No remediation needed." />
        ) : (
          sorted
            .filter(check => check.status !== 'pass')
            .map(check => {
              const label = statusLabel(check.status)
              return (
                <div key={check.id} className="row" style={{ alignItems: 'flex-start' }}>
                  <div className="row-icon">
                    <span className={label.className}>{label.text}</span>
                  </div>
                  <div className="row-main">
                    <div className="row-title">{check.id}</div>
                    <div className="row-sub">{check.summary}</div>
                    {(check.remediation ?? []).map((line, index) => (
                      <div key={index} className="hint-text">
                        {line}
                      </div>
                    ))}
                  </div>
                </div>
              )
            })
        )}
      </Group>

      <Group title="Support bundle" hint="Collects the report and logs so a bug can be diagnosed offline.">
        <Row
          icon="archive"
          title="Write a support bundle"
          sub="Choose a folder; hyprshare writes a timestamped bundle into it."
          right={
            <ActionButton icon="archive" disabled={!desktopAvailable() || busy} onClick={generateBundle}>
              {busy ? 'Writing…' : 'Choose folder…'}
            </ActionButton>
          }
        />
      </Group>

      <Group title={`Environment facts · ${factEntries.length}`}>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <ActionButton variant="secondary" icon="chevron" onClick={() => setShowPassing(v => !v)}>
            {showPassing ? 'Hide facts' : 'Show facts'}
          </ActionButton>
        </div>
        {showPassing && (
          <div className="hint-text mono" style={{ whiteSpace: 'pre-wrap' }}>
            {factEntries.map(([key, value]) => `${key}: ${String(value)}`).join('\n')}
          </div>
        )}
      </Group>
    </>
  )
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export default Diagnostics
