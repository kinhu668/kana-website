/** 進度存取。介面和瀏覽器儲存分開：以後加雲端同步，只要多寫一個 Backend 並沿用 merge。 */
import { DEFAULTS, type Settings } from './session'
import type { Log, Progress } from './srs'

export interface Meta { settings: Settings; lastBackup: number; started: number; lastDone: number; hideInstall: boolean; best: Best }
/** 遊戲的個人最佳：答對幾個。翻牌記最少翻幾次。 */
export interface Best { fast: number; fall: number; match: number }
export interface Snapshot { cards: Progress[]; logs: Log[]; meta: Partial<Meta> }
export interface Backend {
  load(): Promise<Snapshot>
  save(change: { card?: Progress; log?: Log; meta?: Meta }): Promise<void>
  replace(all: Snapshot): Promise<void>
}

const wrap = <T,>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
const finish = (t: IDBTransaction) => new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error) })

export async function indexedDb(name = 'kana-progress'): Promise<Backend> {
  const open = indexedDB.open(name, 1)
  open.onupgradeneeded = () => {
    open.result.createObjectStore('cards', { keyPath: 'id' })
    open.result.createObjectStore('logs', { keyPath: 'id' })
    open.result.createObjectStore('meta')
  }
  const db = await wrap(open)
  const ALL = ['cards', 'logs', 'meta']
  return {
    async load() {
      const t = db.transaction(ALL)
      const [cards, logs, meta] = await Promise.all([wrap(t.objectStore('cards').getAll()), wrap(t.objectStore('logs').getAll()), wrap(t.objectStore('meta').get('meta'))])
      return { cards, logs: logs.sort((a: Log, b: Log) => a.at - b.at), meta: meta ?? {} }
    },
    async save({ card, log, meta }) {
      const t = db.transaction(ALL, 'readwrite')
      if (card) t.objectStore('cards').put(card)
      if (log) t.objectStore('logs').put(log)
      if (meta) t.objectStore('meta').put(meta, 'meta')
      await finish(t)
    },
    async replace(all) {
      const t = db.transaction(ALL, 'readwrite')
      for (const s of ALL) t.objectStore(s).clear()
      all.cards.forEach((c) => t.objectStore('cards').put(c))
      all.logs.forEach((l) => t.objectStore('logs').put(l))
      t.objectStore('meta').put(all.meta, 'meta')
      await finish(t)
    },
  }
}

/** 合併兩份進度：同一張卡取較新的，作答紀錄取聯集。匯入舊備份不會蓋掉新進度。 */
export function merge(a: Snapshot, b: Snapshot): Snapshot {
  const cards = new Map(a.cards.map((c) => [c.id, c]))
  for (const c of b.cards) {
    const old = cards.get(c.id)
    if (!old) cards.set(c.id, c)
    else cards.set(c.id, { ...(c.updated > old.updated ? c : old), created: Math.min(c.created, old.created) })
  }
  const x = cleanMeta(a.meta).best!, y = cleanMeta(b.meta).best!
  const logs = new Map([...a.logs, ...b.logs].map((l) => [l.id, l]))
  return { cards: [...cards.values()], logs: [...logs.values()].sort((p, q) => p.at - q.at), meta: { ...b.meta, ...a.meta, best: { fast: Math.max(x.fast, y.fast), fall: Math.max(x.fall, y.fall), match: x.match && y.match ? Math.min(x.match, y.match) : x.match || y.match } } }
}

const APP = 'kana-website'
export const toFile = (s: Snapshot, now: number) => JSON.stringify({ app: APP, version: 1, exported: new Date(now).toISOString(), ...s })

/** 讀備份檔。格式不對就丟出看得懂的錯誤，絕不寫進一半。 */
export function fromFile(text: string): Snapshot {
  let d: any
  try { d = JSON.parse(text) } catch { throw new Error('這不是備份檔，或檔案已損壞。') }
  if (d?.app !== APP || !Array.isArray(d.cards) || !Array.isArray(d.logs)) throw new Error('這不是本站匯出的備份檔。')
  if (d.version !== 1) throw new Error('這個備份來自較新的版本，請先更新網頁。')
  const num = (o: any, ks: string[]) => ks.every((k) => Number.isFinite(o?.[k]))
  const skill = (o: any) => ['read', 'listen', 'write'].includes(o?.skill) && typeof o.item === 'string' && typeof o.id === 'string'
  const cards = d.cards.every((c: any) => skill(c) && c.id === `${c.item}:${c.skill}` && num(c, ['due', 'stability', 'difficulty', 'scheduledDays', 'reps', 'lapses', 'state', 'last', 'created', 'updated']))
  const logs = d.logs.every((l: any) => skill(l) && typeof l.ok === 'boolean' && num(l, ['rt', 'at']))
  if (!cards || !logs) throw new Error('備份檔的內容不完整，沒有匯入。')
  return { cards: d.cards, logs: d.logs, meta: cleanMeta(d.meta) }
}
export function cleanMeta(m: any): Partial<Meta> {
  const s = m?.settings, n = (v: unknown) => (Number.isFinite(v) ? (v as number) : 0)
  return {
    settings: { newPerDay: [3, 5, 8].includes(s?.newPerDay) ? s.newPerDay : DEFAULTS.newPerDay, answer: s?.answer === 'type' ? 'type' : 'choice', write: s?.write !== false, theme: ['light', 'dark'].includes(s?.theme) ? s.theme : 'auto' },
    lastBackup: n(m?.lastBackup), started: n(m?.started), lastDone: n(m?.lastDone), hideInstall: m?.hideInstall === true,
    best: { fast: n(m?.best?.fast), fall: n(m?.best?.fall), match: n(m?.best?.match) },
  }
}

export class Store {
  cards = new Map<string, Progress>()
  logs: Log[] = []
  meta: Meta = cleanMeta({}) as Meta
  failed = false
  private subs = new Set<() => void>()
  constructor(private backend: Backend | null) {}
  async init() {
    try { if (this.backend) this.take(await this.backend.load()) } catch { this.failed = true }
    if (!this.backend) this.failed = true
  }
  private take(s: Snapshot) { this.cards = new Map(s.cards.map((c) => [c.id, c])); this.logs = s.logs; this.meta = cleanMeta(s.meta) as Meta }
  subscribe(f: () => void) { this.subs.add(f); return () => { this.subs.delete(f) } }
  private async write(p: Promise<void> | undefined) { this.subs.forEach((f) => f()); try { await p } catch { this.failed = true; this.subs.forEach((f) => f()) } }
  record(log: Log, card?: Progress) {
    this.logs.push(log)
    if (card) this.cards.set(card.id, card)
    return this.write(this.backend?.save({ log, card }))
  }
  put(card: Progress) { this.cards.set(card.id, card); return this.write(this.backend?.save({ card })) }
  setMeta(m: Partial<Meta>) { this.meta = { ...this.meta, ...m }; return this.write(this.backend?.save({ meta: this.meta })) }
  snapshot(): Snapshot { return { cards: [...this.cards.values()], logs: this.logs, meta: this.meta } }
  async importFile(text: string) {
    const all = merge(this.snapshot(), fromFile(text))
    if (this.cards.size === 0) all.meta = { ...fromFile(text).meta, hideInstall: this.meta.hideInstall }
    await this.backend?.replace(all) // 先寫成功，才換掉畫面上的進度
    this.take(all); this.subs.forEach((f) => f())
    return all.cards.length
  }
}
