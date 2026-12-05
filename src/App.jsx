import { useState } from 'react';
import { createModel } from './game/ai.js';
import { DuelScreen } from './components/DuelScreen.jsx';
import { ResultScreen } from './components/ResultScreen.jsx';
import { StartScreen } from './components/StartScreen.jsx';

export default function App() {
  const [screen, setScreen] = useState({ name: 'start' });
  // The AI's model of the player persists across rematches for the session.
  const [model, setModel] = useState(createModel);
  const [gamesPlayed, setGamesPlayed] = useState(0);
  const [duelId, setDuelId] = useState(0);

  return (
    <div className="app">
      {screen.name === 'start' && (
        <StartScreen
          gamesPlayed={gamesPlayed}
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
          onComplete={({ match, reads, model: learned }) => {
            setModel(learned);
            setGamesPlayed((n) => n + 1);
            setScreen({ name: 'result', match, reads });
          }}
        />
      )}

      {screen.name === 'result' && (
        <ResultScreen
          match={screen.match}
          reads={screen.reads}
          onRematch={() => setScreen({ name: 'start' })}
          onResetAi={() => {
            setModel(createModel());
            setGamesPlayed(0);
            setScreen({ name: 'start' });
          }}
        />
      )}
    </div>
  );
}
