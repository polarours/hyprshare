import { useState, useEffect } from 'react'
import { runCommand, runJson, runAction, desktopAvailable } from '../api'
import { PageHeader, Group, Row, StatusBanner, EmptyState, ActionButton } from '../components/ui'

interface HistoryItem {
  content: string
  mime_type: string
}

function Clipboard() {
  const [content, setContent] = useState('')
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [status, setStatus] = useState<string>('—')
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pushTarget, setPushTarget] = useState('')
  const [pullSource, setPullSource] = useState('')
  const [pulled, setPulled] = useState<string | null>(null)

  const load = async () => {
    try {
      const [rawHistory, rawStatus] = await Promise.all([
        runJson<HistoryItem[]>(['clipboard-sync', 'history', '--json']),
        runCommand(['clipboard-sync', 'status'])
      ])
      setHistory(rawHistory)
      setStatus(rawStatus.trim())
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** Pulls the peer's newest clipboard and shows what came back. */
  const pullFromPeer = async () => {
    if (!pullSource.trim()) return
    setError(null)
    setMessage(null)
    try {
      const raw = await runAction(['clipboard-sync', 'receive', pullSource.trim(), '--json'])
      const parsed = JSON.parse(raw) as { content?: string; source_device_id?: string }
      setPulled(parsed.content ?? '')
      setMessage(`Pulled ${parsed.content?.length ?? 0} character(s) from ${parsed.source_device_id ?? pullSource.trim()}`)
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  const act = async (args: string[], success: string) => {
    setError(null)
    setMessage(null)
    try {
      const result = await runAction(args)
      setMessage(success + (result.trim() ? ` — ${result.trim()}` : ''))
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  const readClipboard = async () => {
    setError(null)
    setMessage(null)
    try {
      const data = await runJson<{ text?: string }>(['clipboard', 'read', '--json'], 0)
      if (typeof data.text === 'string') {
        setContent(data.text)
        setMessage('Read clipboard into the editor.')
      } else {
        setError('The clipboard read result had no text field.')
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }
  const writeClipboard = () => {
    if (!content.trim()) {
      setError('Enter some text to write.')
      return
    }
    act(['clipboard', 'write', '--text', content], 'Wrote to clipboard')
  }
  const copyItem = (item: HistoryItem) => {
    setContent(item.content)
    act(['clipboard', 'write', '--text', item.content], 'Restored from history')
  }

  return (
    <>
      <PageHeader
        eyebrow="Clipboard"
        title="Clipboard"
        subtitle="Read and write the system clipboard, keep a history, and exchange it with peers."
      />

      {!desktopAvailable() && (
        <StatusBanner kind="message">Clipboard actions require the desktop app.</StatusBanner>
      )}
      {error && <StatusBanner kind="error">{error}</StatusBanner>}
      {message && <StatusBanner kind="message">{message}</StatusBanner>}

      <Group title="Clipboard content">
        <div className="row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
          <textarea
            className="text-input"
            placeholder="Type text to write to the clipboard, or read from it…"
            value={content}
            onChange={e => setContent(e.target.value)}
            rows={5}
          />
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <ActionButton variant="secondary" icon="copy" onClick={readClipboard}>Read</ActionButton>
            <ActionButton icon="clipboard" onClick={writeClipboard}>Write</ActionButton>
          </div>
        </div>
      </Group>

      <Group
        title="Cross-device sync"
        hint="The other device must be running an inbox receiver: hyprshare inbox serve --port <port>. Starting clipboard-sync on it only watches its own clipboard and listens on nothing."
      >
        <Row icon="network" title="Service status" sub={status} />
        <Row
          icon="send"
          title="Push this clipboard"
          sub="Uploads the text above to the peer's inbox receiver"
          right={
            <div className="row-inline-inputs">
              <input
                className="text-input"
                placeholder="host:port"
                aria-label="Push address"
                value={pushTarget}
                onChange={e => setPushTarget(e.target.value)}
              />
              <ActionButton
                variant="secondary"
                icon="send"
                disabled={!pushTarget.trim() || !content.trim()}
                onClick={async () => {
                  try {
                    await runAction(['clipboard-sync', 'push', content])
                    await act(['clipboard-sync', 'send', pushTarget.trim()], 'Pushed to peer')
                  } catch (cause) {
                    setError(cause instanceof Error ? cause.message : String(cause))
                  }
                }}
              >
                Push
              </ActionButton>
            </div>
          }
        />
        <Row
          icon="refresh"
          title="Pull the peer's clipboard"
          sub="Downloads the newest clipboard the peer holds and shows it here"
          right={
            <div className="row-inline-inputs">
              <input
                className="text-input"
                placeholder="host:port"
                aria-label="Pull address"
                value={pullSource}
                onChange={e => setPullSource(e.target.value)}
              />
              <ActionButton
                variant="secondary"
                icon="refresh"
                disabled={!pullSource.trim()}
                onClick={pullFromPeer}
              >
                Pull
              </ActionButton>
            </div>
          }
        />
        {pulled !== null && (
          <Row
            icon="clipboard"
            title="Pulled clipboard"
            sub={pulled || '(empty)'}
            right={
              <ActionButton
                variant="secondary"
                icon="copy"
                onClick={async () => {
                  await act(['clipboard', 'write', '--text', pulled], 'Copied into this clipboard')
                }}
              >
                Use it
              </ActionButton>
            }
          />
        )}
      </Group>

      <Group title={`History · ${history.length}`}>
        {history.length === 0 ? (
          <EmptyState icon="clipboard" title="No clipboard history yet" sub="Values pushed by commands will be kept here." />
        ) : (
          history.slice(0, 12).map((item, index) => (
            <Row
              key={index}
              icon="clipboard"
              title={item.content.length > 80 ? item.content.slice(0, 80) + '…' : item.content}
              sub={item.mime_type}
              right={
                <ActionButton variant="secondary" icon="copy" onClick={() => copyItem(item)}>Restore</ActionButton>
              }
            />
          ))
        )}
      </Group>
    </>
  )
}

export default Clipboard
