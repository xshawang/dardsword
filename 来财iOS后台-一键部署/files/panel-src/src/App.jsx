import React, { useCallback, useEffect, useState } from 'react';
import api, { getToken, setToken, setUnauthHandler } from './api';
import { ToastHost, useToast } from './components/ui';
import Layout, { NAV } from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Devices from './pages/Devices';
import Chain from './pages/Chain';
import WsChat from './pages/WsChat';
import TgChat from './pages/TgChat';
import Assets from './pages/Assets';
import Tasks from './pages/Tasks';
import Sweep from './pages/Sweep';
import Users from './pages/Users';
import Settings from './pages/Settings';

const readHash = () => {
  const h = (location.hash || '').replace(/^#\/?/, '');
  if (h.startsWith('chain')) return 'chain';
  return NAV.some((n) => n.key === h) ? h : 'dashboard';
};
const readChainTab = () => {
  const h = (location.hash || '').replace(/^#\/?/, '');
  return h.startsWith('chain') ? h : 'chain-overview';
};

function Shell({ person, onLogout }) {
  const [page, setPage] = useState(readHash());
  const [chainTab, setChainTab] = useState(readChainTab());
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const onHash = () => { setPage(readHash()); setChainTab(readChainTab()); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const nav = (key, force) => {
    if (String(key).startsWith('chain')) {
      setChainTab(key);
      setPage('chain');
      location.hash = '#/' + key;
      return;
    }
    if (key === page) {
      if (force) { setRefreshing(true); setRefreshKey((k) => k + 1); setTimeout(() => setRefreshing(false), 700); }
      return;
    }
    setPage(key);
    location.hash = '#/' + key;
  };

  const pages = {
    dashboard: <Dashboard onGo={nav} key={'d' + refreshKey} />,
    devices: <Devices key={'v' + refreshKey} />,
    chain: <Chain tab={chainTab} onGo={nav} key={'c' + refreshKey} />,
    ws: <WsChat key={'w' + refreshKey} />,
    tg: <TgChat key={'t2' + refreshKey} />,
    assets: <Assets key={'a' + refreshKey} />,
    tasks: <Tasks key={'t' + refreshKey} />,
    sweep: <Sweep key={'s' + refreshKey} />,
    users: <Users key={'u' + refreshKey} />,
    settings: <Settings key={'g' + refreshKey} />,
  };

  return (
    <Layout page={page} onNav={nav} person={person} refreshing={refreshing} onLogout={onLogout}
      online={{ tasks: 0 }}>
      <div key={page + refreshKey} className="anim-up">{pages[page]}</div>
    </Layout>
  );
}

function Root() {
  const [token, setTok] = useState(getToken());
  const [person, setPerson] = useState(null);
  const [booting, setBooting] = useState(!!getToken());
  const toast = useToast();

  const logout = useCallback(() => { setToken(''); setTok(''); setPerson(null); }, []);

  useEffect(() => {
    setUnauthHandler(() => { setToken(''); setTok(''); setPerson(null); toast('登录已过期，请重新登录', 'err'); });
  }, [toast]);

  useEffect(() => {
    if (!token) { setBooting(false); return; }
    setBooting(true);
    api.person().then((p) => setPerson(p)).catch(() => logout()).finally(() => setBooting(false));
  }, [token, logout]);

  if (!token) return <Login onDone={(t) => setTok(t)} />;
  if (booting) {
    return (
      <div className="relative z-10 grid min-h-screen place-items-center">
        <div className="flex flex-col items-center gap-4">
          <div className="grid h-14 w-14 place-items-center rounded-2xl border border-gold/30 bg-gold/10 shadow-glow animate-pulse">
            <span className="text-[22px] font-black gold-text">财</span>
          </div>
          <div className="text-[12.5px] tracking-widest text-muted">正在校验会话…</div>
        </div>
      </div>
    );
  }
  return <Shell person={person} onLogout={logout} />;
}

export default function App() {
  return <ToastHost><Root /></ToastHost>;
}
