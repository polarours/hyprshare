import React, { useState, useEffect } from 'react'
import { api, uploadFiles, runJson, runAction, pickPath, pickFiles, desktopAvailable, type Inbox } from '../api'
import { Icon } from '../components/Icon'
import { PageHeader, Group, Row, StatusBanner, EmptyState, ActionButton } from '../components/ui'

interface InboxStatus {
  configured_receive_dir: string
  resolved_receive_dir: string
  exists: boolean
  is_directory: boolean
  writable: boolean
  default_host: string
  default_port: number
  advertised_hosts: string[]
}

interface HistoryEntry {
  entry_id: string
  file_name: string
  bytes_received: number
  received_at_unix: number
  sha256?: string
}

function FileTransfer() {
  const [files, setFiles] = useState<File[]>([])
  const [putAddress, setPutAddress] = useState('')
  const [putToken, setPutToken] = useState('')
  const [putFiles, setPutFiles] = useState<string[]>([])
  const [putBusy, setPutBusy] = useState(false)
  const [inbox, setInbox] = useState<Inbox | null>(null)
  const [status, setStatus] = useState<InboxStatus | null>(null)
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [uploading, setUploading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [shareResult, setShareResult] = useState<string | null>(null)

  const load = async () => {
    // The browser build can read the receive directory over REST but has no
    // route for the CLI-only status and history. Skipping those calls keeps
    // the page from showing a red error while the panels sit on "Loading…".
    if (!desktopAvailable()) {
      try {
        setInbox(await api.inbox())
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause))
      }
      return
    }
    try {
      const [inboxInfo, inboxStatus, rawHistory] = await Promise.all([
        api.inbox(),
        runJson<InboxStatus>(['inbox', 'status', '--json']),
        runJson<HistoryEntry[]>(['inbox', 'history', '--json'])
      ])
      setInbox(inboxInfo)
      setStatus(inboxStatus)
      setHistory(rawHistory)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) setFiles(Array.from(e.target.files))
  }

  const handleUpload = async () => {
    setUploading(true)
    setMessage(null)
    setError(null)
    try {
      const result = await uploadFiles(files)
      setMessage(`Sent ${result.files ?? files.length} file(s) to the inbox.`)
      setFiles([])
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setUploading(false)
    }
  }

  /** Pushes the chosen files into another device's inbox receiver. */
  const sendToDevice = async () => {
    if (putFiles.length === 0 || !putAddress.trim()) return
    setError(null)
    setMessage(null)
    setPutBusy(true)
    try {
      const args = ['inbox', 'put', putAddress.trim(), ...putFiles]
      if (putToken.trim()) {
        args.push('--token', putToken.trim())
      }
      args.push('--json')
      const raw = await runAction(args)
      const parsed = safeParse(raw) as
        | { upload_count?: number; bytes_sent?: number; uploads?: Array<{ bytes_sent?: number }> }
        | null
      const count = parsed?.upload_count ?? putFiles.length
      const bytes =
        parsed?.bytes_sent ?? (parsed?.uploads ?? []).reduce((sum, u) => sum + (u.bytes_sent ?? 0), 0)
      setMessage(`Sent ${count} file(s), ${bytes} byte(s) to ${putAddress.trim()}`)
      setPutFiles([])
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setPutBusy(false)
    }
  }

  const clearHistory = async () => {
    setError(null)
    try {
      await runAction(['inbox', 'history', 'clear', '--json'])
      setMessage('Transfer history cleared.')
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  const shareClipboard = async () => {
    setError(null)
    setShareResult(null)
    try {
      const result = await runAction(['share', 'clipboard', '--json'])
      setShareResult(result.trim())
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  const sharePath = async (folder: boolean) => {
    const path = await pickPath(folder ? 'folder' : 'file')
    if (!path) return
    setError(null)
    setShareResult(null)
    try {
      const args = ['share', folder ? 'folder' : 'file', path, '--json']
      const result = await runAction(args)
      setShareResult(result.trim())
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Transfer"
        title="File Transfer"
        subtitle="Send files to the inbox on this machine, share local files, and review history."
      />

      {!desktopAvailable() && (
        <StatusBanner kind="message">
          Some actions here require the desktop app. Open hyprshare-desktop to use them.
        </StatusBanner>
      )}
      {error && <StatusBanner kind="error">{error}</StatusBanner>}
      {message && <StatusBanner kind="message">{message}</StatusBanner>}

      <Group title="Receiving inbox">
        {status ? (
          <>
            <Row
              icon="folder"
              title={status.resolved_receive_dir}
              sub={`Configured: ${status.configured_receive_dir}`}
              right={
                <span className={`badge ${status.writable ? 'good' : 'warn'}`}>
                  <span className={`dot ${status.writable ? 'pass' : 'warn'}`} />
                  {status.writable ? 'Ready' : 'Not writable'}
                </span>
              }
            />
            <Row
              icon="network"
              title="Listen address"
              sub={`${status.default_host}:${status.default_port}`}
              value={status.advertised_hosts?.length ? `${status.advertised_hosts.length} addresses` : '—'}
            />
          </>
        ) : (
          <EmptyState
            icon="folder"
            title={desktopAvailable() ? 'Loading inbox status…' : 'Inbox status needs the desktop app'}
            sub={
              desktopAvailable()
                ? 'Reading from the CLI.'
                : 'The browser build can still receive uploads below; detailed status is CLI-only.'
            }
          />
        )}
      </Group>

      <Group
        title="Copy into this machine's inbox"
        hint="These files stay on this computer — they are copied into the receive directory, not sent anywhere."
      >
        <div className="dropzone">
          <input type="file" multiple onChange={handleFileChange} id="file-input" style={{ display: 'none' }} />
          <div className="drop-icon"><Icon name="upload" /></div>
          <div className="drop-title">Choose files to copy</div>
          <div className="drop-hint">They are placed in the inbox receive directory on this machine.</div>
          <label htmlFor="file-input" className="btn"><Icon name="file" /> Select Files</label>
        </div>
      </Group>

      {files.length > 0 && (
        <Group title={`Selected files · ${files.length}`}>
          {files.map((file, index) => (
            <div key={index} className="file-item">
              <div className="file-badge">{file.name.split('.').pop()?.slice(0, 4) || 'file'}</div>
              <div className="row-main">
                <div className="row-title">{file.name}</div>
                <div className="row-sub">{(file.size / 1024).toFixed(1)} KB</div>
              </div>
            </div>
          ))}
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <ActionButton variant="secondary" icon="trash" onClick={() => setFiles([])} disabled={uploading}>Clear</ActionButton>
            <span style={{ marginLeft: 10 }}>
              <ActionButton icon="upload" onClick={handleUpload} disabled={uploading}>
                {uploading ? 'Copying…' : 'Copy into inbox'}
              </ActionButton>
            </span>
          </div>
        </Group>
      )}

      <Group
        title="Send to another device"
        hint="Pushes the files straight into that device's inbox receiver — this is the one that leaves the machine."
      >
        <Row
          icon="network"
          title="Receiver address"
          sub="host:port of the other device's inbox receiver"
          right={
            <input
              className="text-input"
              value={putAddress}
              placeholder="192.168.1.50:28556"
              aria-label="Send address"
              disabled={!desktopAvailable() || putBusy}
              onChange={e => setPutAddress(e.target.value)}
            />
          }
        />
        <Row
          icon="shield"
          title="Token"
          sub="Only if the receiver requires one"
          right={
            <input
              className="text-input"
              value={putToken}
              placeholder="optional"
              aria-label="Send token"
              disabled={!desktopAvailable() || putBusy}
              onChange={e => setPutToken(e.target.value)}
            />
          }
        />
        <Row
          icon="file"
          title={putFiles.length === 0 ? 'No files chosen' : `${putFiles.length} file(s) chosen`}
          sub={putFiles.length === 0 ? 'Choose what to push to the other device' : putFiles.join(', ')}
          right={
            <div className="row-inline-inputs">
              <ActionButton
                variant="secondary"
                icon="file"
                disabled={!desktopAvailable() || putBusy}
                onClick={async () => {
                  const picked = await pickFiles()
                  if (picked.length > 0) setPutFiles(picked)
                }}
              >
                Choose files…
              </ActionButton>
              <ActionButton
                icon="send"
                disabled={
                  !desktopAvailable() || putBusy || putFiles.length === 0 || !putAddress.trim()
                }
                onClick={sendToDevice}
              >
                {putBusy ? 'Sending…' : 'Send'}
              </ActionButton>
            </div>
          }
        />
      </Group>

      <Group title="Share a file, folder, or clipboard">
        <Row
          icon="share"
          title="Stage a share session"
          sub="Share a path or your current clipboard text — serve it from the Sessions page."
          right={
            <span style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap' }}>
              <ActionButton variant="secondary" icon="file" onClick={() => sharePath(false)}>File</ActionButton>
              <ActionButton variant="secondary" icon="folder" onClick={() => sharePath(true)}>Folder</ActionButton>
              <ActionButton variant="secondary" icon="clipboard" onClick={shareClipboard}>Clipboard</ActionButton>
            </span>
          }
        />
        {shareResult && <div className="hint-text mono" style={{ whiteSpace: 'pre-wrap' }}>{shareResult}</div>}
      </Group>

      <Group title={`Transfer history · ${history.length}`}>
        {history.length === 0 ? (
          <EmptyState icon="archive" title="No transfers yet" sub="Files you receive will be listed here." />
        ) : (
          <>
            {history.slice(0, 12).map(entry => (
              <Row
                key={entry.entry_id}
                icon="file"
                title={entry.file_name}
                sub={`${(entry.bytes_received / 1024).toFixed(1)} KB · ${new Date(entry.received_at_unix * 1000).toLocaleString()}`}
                value={entry.sha256 ? <span className="mono">{entry.sha256.slice(0, 10)}…</span> : undefined}
              />
            ))}
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <ActionButton variant="secondary" icon="trash" onClick={clearHistory}>Clear history</ActionButton>
            </div>
          </>
        )}
      </Group>

      {inbox && <div className="hint-text">Inbox reports {inbox.history_entries} history entries.</div>}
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

export default FileTransfer
