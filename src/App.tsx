import { useEffect, useState } from 'react';
import { BarChart3, Loader2, MessageSquare, ScrollText, Server, Sparkles } from 'lucide-react';
import { api } from './api';
import type { Provider } from './types';
import ChatView from './components/ChatView';
import DashboardView from './components/DashboardView';
import LogsView from './components/LogsView';
import ProvidersView from './components/ProvidersView';

type Tab = 'chat' | 'dashboard' | 'logs' | 'providers';

const TABS: { id: Tab; label: string; icon: typeof MessageSquare }[] = [
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
  { id: 'logs', label: 'Nhật ký', icon: ScrollText },
  { id: 'providers', label: 'Nhà cung cấp', icon: Server },
];

export default function App() {
  const [tab, setTab] = useState<Tab>(() => (localStorage.getItem('hub.tab') as Tab) || 'chat');
  const [providers, setProviders] = useState<Provider[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [chatBusy, setChatBusy] = useState(false);

  const refreshProviders = () => api.providers().then(setProviders).catch((e) => setLoadError(String(e.message || e)));
  useEffect(() => { refreshProviders(); }, []);
  useEffect(() => {
    localStorage.setItem('hub.tab', tab);
    if (tab === 'providers') refreshProviders();
  }, [tab]);

  return (
    <div className="flex h-[100dvh] flex-col md:flex-row">
      <nav className="flex shrink-0 items-center gap-1 border-b border-indigo-500/20 bg-[#050817]/85 px-2 py-2 backdrop-blur-md md:w-56 md:flex-col md:items-stretch md:border-b-0 md:border-r md:px-3 md:py-4">
        <div className="mr-2 flex items-center gap-2.5 px-2 md:mb-6 md:mr-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-cyan-400/50 bg-gradient-to-br from-cyan-500/25 via-indigo-600/30 to-violet-600/30 shadow-[0_0_18px_rgba(56,189,248,0.35)]">
            <Sparkles size={18} className="text-cyan-300" />
          </div>
          <div className="hidden md:block">
            <div className="bg-gradient-to-r from-cyan-300 via-indigo-200 to-amber-200 bg-clip-text font-bold leading-tight text-transparent">
              AI Model Hub
            </div>
            <div className="text-[10px] font-semibold tracking-widest text-cyan-400/80">GALAXY COMMAND</div>
          </div>
        </div>

        {TABS.map((t) => {
          const active = tab === t.id;
          const isRunningChat = t.id === 'chat' && chatBusy;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition ${
                active
                  ? 'border border-cyan-400/30 bg-gradient-to-r from-cyan-500/20 to-violet-600/20 text-cyan-200 shadow-[0_0_12px_rgba(56,189,248,0.15)]'
                  : 'border border-transparent text-slate-400 hover:bg-indigo-500/15 hover:text-slate-100'
              }`}
            >
              {isRunningChat ? <Loader2 size={18} className="animate-spin text-cyan-400" /> : <t.icon size={18} />}
              <span className="hidden sm:inline">{t.label}</span>
              {isRunningChat && (
                <span className="ml-auto hidden rounded-full bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-medium text-cyan-300 md:inline">
                  Đang chạy
                </span>
              )}
            </button>
          );
        })}

        <div className="ml-auto hidden text-[11px] text-slate-400 md:mt-auto md:ml-0 md:block md:px-2">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-cyan-400 shadow-[0_0_8px_#22d3ee]" />{' '}
          {providers.filter((p) => p.configured).length}/{providers.length} provider sẵn sàng
        </div>
      </nav>

      <main className="min-h-0 min-w-0 flex-1 overflow-hidden">
        {loadError && (
          <div className="m-4 rounded-lg border border-red-800 bg-red-950/50 p-3 text-sm text-red-300">
            Không kết nối được backend: {loadError}. Hãy chạy <code>npm run dev</code>.
          </div>
        )}
        {/* Giữ ChatView luôn mount để chuyển tab không làm ngắt stream hoặc mất trạng thái loading */}
        <div className={tab === 'chat' ? 'h-full' : 'hidden'}>
          <ChatView providers={providers} onBusyChange={setChatBusy} />
        </div>
        {tab === 'dashboard' && <DashboardView providers={providers} />}
        {tab === 'logs' && <LogsView providers={providers} />}
        {tab === 'providers' && <ProvidersView providers={providers} onRefresh={refreshProviders} />}
      </main>
    </div>
  );
}
