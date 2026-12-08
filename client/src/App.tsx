import { BrowserRouter, Link, NavLink, Route, Routes } from 'react-router'
import { setSession } from './lib/api'
import { useSession } from './lib/hooks'
import { AskPage } from './pages/Ask'
import { AuthPage } from './pages/Auth'
import { HistoryPage } from './pages/History'
import { NewRunPage } from './pages/NewRun'
import { RunPage } from './pages/RunView'
import { Empty } from './components/ui'

const nav = ({ isActive }: { isActive: boolean }) =>
  `rounded-lg px-3 py-2 text-sm font-semibold ${isActive ? 'bg-turmeric text-paddy' : 'text-white hover:bg-white/10'}`

export function App() {
  const session = useSession()
  if (!session) return <AuthPage />
  return (
    <BrowserRouter>
      <header className="border-b-4 border-turmeric bg-paddy text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2">
          <Link to="/" className="flex items-center gap-2">
            <img src="/leaf.svg" alt="" className="size-9" />
            <span className="leading-tight">
              <span lang="te" className="block text-lg font-bold leading-tight">రైతు మిత్ర</span>
              <span className="block text-xs text-emerald-200">Raitu Mitra</span>
            </span>
          </Link>
          <nav aria-label="Main" className="flex items-center gap-1">
            <NavLink to="/" end className={nav}>New</NavLink>
            <NavLink to="/ask" className={nav}>Ask</NavLink>
            <NavLink to="/history" className={nav}>History</NavLink>
            <button type="button" className="cursor-pointer rounded-lg px-3 py-2 text-sm font-semibold text-emerald-200 hover:bg-white/10" onClick={() => setSession(null)}>
              Log out
            </button>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-7xl p-4">
        <Routes>
          <Route path="/" element={<NewRunPage />} />
          <Route path="/runs/:id" element={<RunPage />} />
          <Route path="/ask" element={<AskPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="*" element={<Empty title="Page not found"><Link to="/" className="underline">Go home</Link></Empty>} />
        </Routes>
      </main>
    </BrowserRouter>
  )
}
