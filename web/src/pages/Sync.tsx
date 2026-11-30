import { useState, useEffect } from 'react'
import { runJson, runAction, pickPath, desktopAvailable } from '../api'
import { PageHeader, Group, Row, StatusBanner, EmptyState, ActionButton } from '../components/ui'

interface SyncStatus {
  status: string
  pid?: number
  rules?: number
}

interface SyncRule {
  id: string
  name: string
  remote_device_id: string
  remote_address: string
}

function Sync() {
  const [status, setStatus] = useState<SyncStatus | null>(null)
  const [rules, setRules] = useState<SyncRule[]>([])
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [localPath, setLocalPath] = useState('')
  const [deviceId, setDeviceId] = useState('')
  const [address, setAddress] = useState('')
  const [token, setToken] = useState('')
  const [pendingRemove, setPendingRemove] = useState<string | null>(null)

  const load = async () => {
    try {
      const [statusData, ruleData] = await Promise.all([
        runJson<SyncStatus>(['sync', 'status', '--json'], 0),
        runJson<SyncRule[]>(['sync', 'list', '--json'], 0),
      ])
      setStatus(statusData)
      setRules(ruleData)
      setError(null)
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

  const act = async (args: string[], success: string, key: string) => {
    setError(null)
    setMessage(null)
    setBusy(key)
    try {
      const result = await runAction(args)
      setMessage(success + (result.trim() && !result.trim().startsWith('{') ? ` — ${result.trim()}` : ''))
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(null)
    }
  }

  const addRule = async () => {
    if (!localPath.trim() || !deviceId.trim()) return
    const args = ['sync', 'add', localPath.trim(), deviceId.trim(), '--json']
    if (address.trim()) {
      args.splice(4, 0, '--address', address.trim())
    }
    if (token.trim()) {
      args.splice(args.length - 1, 0, '--token', token.trim())
    }
    await act(args, 'Sync rule added', 'add')
    setDeviceId('')
    setAddress('')
    setToken('')
  }

  const syncNow = async (rule: SyncRule) => {
    setError(null)
    setMessage(null)
    setBusy(rule.id)
    try {
      const raw = await runAction(['sync', 'now', rule.id, '--json'])
      const parsed = safeParse(raw) as
        | { status?: string; files_sent?: number; bytes_sent?: number; failures?: string[] }
        | null
      if (parsed?.failures && parsed.failures.length > 0) {
        setError(`${rule.remote_device_id}: ${parsed.failures.join('; ')}`)
      } else {
        setMessage(
          `Synced ${parsed?.files_sent ?? 0} file(s), ${parsed?.bytes_sent ?? 0} byte(s) to ${rule.remote_device_id}`,
        )
      }
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(null)
    }
  }

  if (loading) {
    return (
      <div className="loading">
        <div className="spinner" />
        <div>Loading sync rules…</div>
      </div>
    )
  }

  const running = status?.status === 'running'

  return (
    <>
      <PageHeader
        eyebrow="Sync"
        title="Folder sync"
        subtitle="Watch a folder and push its files to a peer's inbox receiver."
      />

      {!desktopAvailable() && (
        <StatusBanner kind="message">
          Managing sync needs the desktop app; the rules below are read-only here.
        </StatusBanner>
      )}
      {error && <StatusBanner kind="error">{error}</StatusBanner>}
      {message && <StatusBanner kind="message">{message}</StatusBanner>}

      <Group title="Service" hint="Automatic syncing only runs while this service is up.">
        <Row
          icon="refresh"
          title={running ? 'Sync service is running' : 'Sync service is stopped'}
          sub={
            running
              ? `pid ${status?.pid ?? '?'} · watching ${rules.length} rule${rules.length === 1 ? '' : 's'}`
              : 'Start it to sync on file changes; manual "Sync now" works either way.'
          }
          right={
            <ActionButton
              variant={running ? 'secondary' : 'primary'}
              icon={running ? 'stop' : 'play'}
              disabled={!desktopAvailable() || busy !== null}
              onClick={() =>
                running
                  ? act(['sync', 'stop', '--json'], 'Sync service stopped', 'service')
                  : act(['sync', 'start', '--json'], 'Sync service started', 'service')
              }
            >
              {running ? 'Stop' : 'Start'}
            </ActionButton>
          }
        />
      </Group>

      <Group title={`Rules · ${rules.length}`}>
        {rules.length === 0 ? (
          <EmptyState
            icon="refresh"
            title="No sync rules"
            sub="Add a rule below: a local folder and the peer that should receive it."
          />
        ) : (
          rules.map(rule => (
            <Row
              key={rule.id}
              icon="folder"
              title={rule.name}
              sub={
                rule.remote_address
                  ? `to ${rule.remote_device_id} at ${rule.remote_address}`
                  : `to ${rule.remote_device_id} (no address set)`
              }
              value={<span className="mono">{rule.id}</span>}
              right={
                pendingRemove === rule.id ? (
                  <div className="row-inline-inputs">
                    <ActionButton variant="secondary" onClick={() => setPendingRemove(null)}>
                      Cancel
                    </ActionButton>
                    <ActionButton
                      icon="trash"
                      onClick={async () => {
                        setPendingRemove(null)
                        await act(['sync', 'remove', rule.id, '--json'], 'Rule removed', rule.id)
                      }}
                    >
                      Confirm
                    </ActionButton>
                  </div>
                ) : (
                  <div className="row-inline-inputs">
                    <ActionButton
                      variant="secondary"
                      icon="send"
                      disabled={!desktopAvailable() || busy !== null}
                      onClick={() => syncNow(rule)}
                    >
                      Sync now
                    </ActionButton>
                    <ActionButton
                      variant="secondary"
                      icon="trash"
                      disabled={!desktopAvailable() || busy !== null}
                      onClick={() => setPendingRemove(rule.id)}
                    >
                      Remove
                    </ActionButton>
                  </div>
                )
              }
            />
          ))
        )}
      </Group>

      <Group title="Add a rule" hint="The peer must run an inbox receiver at the address you give.">
        <Row
          icon="folder"
          title="Local folder"
          sub={localPath || 'Choose the folder to push'}
          right={
            <ActionButton
              variant="secondary"
              icon="folder"
              disabled={!desktopAvailable()}
              onClick={async () => {
                const picked = await pickPath('folder')
                if (picked) setLocalPath(picked)
              }}
            >
              Choose…
            </ActionButton>
          }
        />
        <Row
          icon="device"
          title="Peer device id"
          sub="The device id of the receiver"
          right={
            <input
              className="text-input"
              value={deviceId}
              placeholder="device-id"
              aria-label="Peer device id"
              disabled={!desktopAvailable()}
              onChange={e => setDeviceId(e.target.value)}
            />
          }
        />
        <Row
          icon="network"
          title="Receiver address"
          sub="host:port of the peer's inbox"
          right={
            <input
              className="text-input"
              value={address}
              placeholder="127.0.0.1:28556"
              aria-label="Receiver address"
              disabled={!desktopAvailable()}
              onChange={e => setAddress(e.target.value)}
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
              value={token}
              placeholder="optional"
              aria-label="Receiver token"
              disabled={!desktopAvailable()}
              onChange={e => setToken(e.target.value)}
            />
          }
        />
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <ActionButton
            icon="plus"
            disabled={!desktopAvailable() || busy !== null || !localPath || !deviceId.trim()}
            onClick={addRule}
          >
            Add rule
          </ActionButton>
        </div>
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

export default Sync
