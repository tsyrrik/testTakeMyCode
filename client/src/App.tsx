import { useState } from "react";
import { LeftPanel } from "./LeftPanel";
import { SelectedPanel } from "./SelectedPanel";

export function App() {
  const [refreshToken, setRefreshToken] = useState(0);
  const refreshBoth = () => setRefreshToken((value) => value + 1);

  return (
    <main className="page-shell">
      <header className="hero">
        <div>
          <p className="overline">Fullstack test assignment</p>
          <h1>
            Миллион элементов.
            <br />
            <span>Один понятный порядок.</span>
          </h1>
        </div>
        <div className="architecture-note">
          <span className="live-dot" />
          <div>
            <strong>Состояние на сервере</strong>
            <small>Очереди: чтение/изменение 1 с · добавление 10 с</small>
          </div>
        </div>
      </header>

      <div className="workspace">
        <LeftPanel refreshToken={refreshToken} refreshBoth={refreshBoth} />
        <div className="direction" aria-hidden="true">
          ⇄
        </div>
        <SelectedPanel refreshToken={refreshToken} refreshBoth={refreshBoth} />
      </div>
    </main>
  );
}
