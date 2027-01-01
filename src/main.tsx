import { render } from 'preact'
import '@fontsource/klee-one/600.css'
import './style.css'
import { indexedDb, Store } from './lib/store'
import { watchTheme } from './lib/theme'
import { App, StoreContext } from './ui/app'

const backend = await indexedDb().catch(() => null)
const store = new Store(backend)
await store.init()
watchTheme()
navigator.storage?.persist?.().catch(() => {}) // 請瀏覽器盡量別清掉進度
render(<StoreContext.Provider value={store}><App /></StoreContext.Provider>, document.getElementById('app')!)
