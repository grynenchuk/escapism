import './draft.css';
import './simulator.css';
import './fit.css';

import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';

import { useSimulator } from '@/features/simulator/api';
import { CreateCharacter } from '@/features/simulator/CreateCharacter';
import { Game } from '@/features/simulator/Game';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';

import { ToolsNav } from './ToolsNav';

export function SimulatorPage() {
  const state = useSimulator();

  return (
    <div className="sim">
      <title>Симулятор письменника · Escapism</title>
      <header className="draft-bar">
        <Link to="/author" className="draft-back" aria-label="До майстерні">
          <ArrowLeft aria-hidden="true" size={18} />
          <span>До майстерні</span>
        </Link>
        <h1 className="draft-bar-gap">Симулятор письменника</h1>
      </header>
      <ToolsNav />
      {state.isPending ? (
        <Loader full label="Відкриваємо гру…" />
      ) : state.isError ? (
        <ErrorState title={state.error.message} onRetry={() => void state.refetch()} />
      ) : state.data ? (
        <Game game={state.data} />
      ) : (
        <CreateCharacter />
      )}
    </div>
  );
}
