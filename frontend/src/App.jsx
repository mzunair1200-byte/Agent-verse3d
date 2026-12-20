// App shell: the 3D canvas at the back, HTML UI layers on top.
import { useEffect, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei';
import Game from './world/Game.jsx';
import Hud from './ui/Hud.jsx';
import Dialog from './ui/Dialog.jsx';
import Joystick from './ui/Joystick.jsx';
import StartScreen from './ui/StartScreen.jsx';
import LoadingScreen from './ui/LoadingScreen.jsx';
import ReportModal from './ui/ReportModal.jsx';
import AuthModal from './ui/AuthModal.jsx';
import TaskModal from './ui/TaskModal.jsx';
import OptionsPanel from './ui/OptionsPanel.jsx';
import HistoryPanel from './ui/HistoryPanel.jsx';
import DemoBadge from './ui/DemoBadge.jsx';
import Presentation from './ui/Presentation.jsx';
import { useSettings } from './store/useSettings.js';
import { useAuth } from './auth/useAuth.js';
import { IS_TOUCH, useKeyboard } from './input/input.js';
import { disconnectRun } from './events/socket.js';

export default function App() {
  useKeyboard();
  // Phones start at a lower resolution; PerformanceMonitor lowers it further
  // if the frame rate drops, and raises it again when there is headroom.
  const [dpr, setDpr] = useState(IS_TOUCH ? 1.25 : 1.75);
  // Low quality caps the resolution at 1 (fewer pixels to draw).
  const low = useSettings((s) => s.quality === 'low' || s.autoLow);
  const presentation = useSettings((s) => s.presentation);
  const maxDpr = low ? 1 : IS_TOUCH ? 1.5 : 2;
  const mountedAt = useRef(performance.now());
  const strikes = useRef(0);

  // On load: check whether the saved login is still valid.
  useEffect(() => {
    useAuth.getState().restore();
    return disconnectRun;
  }, []);

  return (
    <div className={`app ${presentation ? 'presentation' : ''}`}>
      <Canvas
        shadows="percentage"
        dpr={Math.min(dpr, maxDpr)}
        camera={{ fov: 42, near: 0.5, far: 300, position: [12, 22, 30] }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
      >
        <PerformanceMonitor
          onIncline={() => setDpr((d) => Math.min(d + 0.25, maxDpr))}
          onDecline={(api) => {
            setDpr((d) => Math.max(d - 0.25, 0.75));
            // The floor is 24 fps. Lowering the resolution comes first; if the average is still
            // under 24 after that, twice in a row, switch to Low quality for this visit.
            // The first 10 s are ignored: loading the models always stutters.
            const mean = api.averages.reduce((a, b) => a + b, 0) / api.averages.length;
            if (performance.now() - mountedAt.current < 10000 || mean >= 24) strikes.current = 0;
            else if (++strikes.current >= 2) useSettings.getState().setAutoLow(true);
          }}
        />
        <Game />
      </Canvas>
      <Hud />
      <Dialog />
      {IS_TOUCH && <Joystick />}
      <HistoryPanel />
      <ReportModal />
      <TaskModal />
      <OptionsPanel />
      <AuthModal />
      <StartScreen />
      <LoadingScreen />
      <DemoBadge />
      <Presentation />
    </div>
  );
}
