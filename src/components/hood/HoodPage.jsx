// "Under the hood": a hidden page at #/hood that shows the server's protections at work.
// It is not in the tab bar, and shows nothing without the operations key.
import { useEffect, useState } from 'react';
import { api, waker } from '../../api/index.js';
import { createOps, opsProblem } from '../../ops/ops.js';
import { Architecture, Checks, Counters, KeyForm, Lab } from './views.jsx';
import '../../styles/hood.css';

const REFRESH_MS = 5000;

export default function HoodPage({ onClose }) {
  const [ops, setOps] = useState(null); // holds the key, in memory only
  const [data, setData] = useState({ counters: null, checks: null });
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(null); // 'open' | 'lab'
  const [error, setError] = useState('');

  const read = async (client) => {
    const [counters, checks] = await Promise.all([client.counters(), client.checks()]);
    setData({ counters, checks });
  };

  async function open(key) {
    setBusy('open');
    setError('');
    try {
      await waker.wake(); // a sleeping server takes a while: wait for it first
      const client = createOps(api, key);
      await read(client);
      setOps(client);
    } catch (e) {
      setError(opsProblem(e));
    } finally {
      setBusy(null);
    }
  }

  async function run(attempts) {
    setBusy('lab');
    setError('');
    try {
      setResult(await ops.lab(attempts));
      await read(ops);
    } catch (e) {
      setError(opsProblem(e));
    } finally {
      setBusy(null);
    }
  }

  // the counters and checks stay live while the page is open and on screen
  useEffect(() => {
    if (!ops) return undefined;
    const t = setInterval(() => {
      if (!document.hidden) read(ops).catch((e) => setError(opsProblem(e)));
    }, REFRESH_MS);
    return () => clearInterval(t);
  }, [ops]);

  return (
    <div className="app">
      <main className="screen hood">
        <header className="hood__head">
          <h1 className="contest__title">Under the hood</h1>
          <button type="button" className="btn btn--ghost btn--s" onClick={onClose}>Back to the app</button>
        </header>
        <div aria-live="polite">{error && <p className="exp-notice exp-notice--error">{error}</p>}</div>
        {!ops ? <KeyForm onOpen={open} busy={busy === 'open'} /> : (
          <>
            <Lab result={result} busy={busy === 'lab'} onRun={run} />
            <Counters counters={data.counters} />
            <Checks checks={data.checks} />
          </>
        )}
        <Architecture />
      </main>
    </div>
  );
}
