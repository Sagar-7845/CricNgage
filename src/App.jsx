import { useEffect, useState } from 'react';
import { clearModel, loadModel, saveModel } from './game/memoryStore.js';
import { DuelScreen } from './components/DuelScreen.jsx';
import { ResultScreen } from './components/ResultScreen.jsx';
import { SettingsSheet } from './components/SettingsSheet.jsx';
import { StartScreen } from './components/StartScreen.jsx';

export default function App() {
  const [screen, setScreen] = useState({ name: 'start' });
  // The AI's memory of the player, persisted in localStorage after every ball.
  const [model, setModel] = useState(() => loadModel());
  const [duelId, setDuelId] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    saveModel(model);
  }, [model]);

  const openSettings = () => setSettingsOpen(true);

  return (
    <div className="app">
      {screen.name === 'start' && (
        <StartScreen
          model={model}
          onOpenSettings={openSettings}
          onStart={(firstBatter) => {
            setDuelId((n) => n + 1);
            setScreen({ name: 'duel', firstBatter });
          }}
        />
      )}

      {screen.name === 'duel' && (
        <DuelScreen
          key={duelId}
          firstBatter={screen.firstBatter}
          model={model}
          onModelChange={setModel}
          onComplete={({ match, reads }) => setScreen({ name: 'result', match, reads })}
        />
      )}

      {screen.name === 'result' && (
        <ResultScreen
          match={screen.match}
          reads={screen.reads}
          onRematch={() => setScreen({ name: 'start' })}
          onOpenSettings={openSettings}
        />
      )}

      <SettingsSheet
        open={settingsOpen}
        model={model}
        onClose={() => setSettingsOpen(false)}
        onResetMemory={() => setModel(clearModel())}
      />
    </div>
  );
}
