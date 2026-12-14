// App shell: the 3D canvas at the back, HTML UI layers on top.
import { useEffect, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei';
import Game from './world/Game.jsx';
import Hud from './ui/Hud.jsx';
import Dialog from './ui/Dialog.jsx';
import Joystick from './ui/Joystick.jsx';
import StartScreen from './ui/StartScreen.jsx';
import ReportModal from './ui/ReportModal.jsx';
import AuthModal from './ui/AuthModal.jsx';
import { useAuth } from './auth/useAuth.js';
import { IS_TOUCH, useKeyboard } from './input/input.js';
import { goLive, leaveLive, liveUrlFromQuery } from './events/socket.js';

export default function App() {
  useKeyboard();
  // Phones start at a lower resolution; PerformanceMonitor lowers it further
  // if the frame rate drops, and raises it again when there is headroom.
  const [dpr, setDpr] = useState(IS_TOUCH ? 1.25 : 1.75);

  // On load: check the saved login, then, if the URL has ?ws=..., go live
  // (goLive asks for a login first when nobody is logged in).
  useEffect(() => {
    let cancelled = false;
    useAuth.getState().restore().then(() => {
      const url = liveUrlFromQuery();
      if (url && !cancelled) goLive(url);
    });
    return () => {
      cancelled = true;
      leaveLive();
    };
  }, []);

  return (
    <div className="app">
      <Canvas
        shadows="percentage"
        flat
        dpr={dpr}
        camera={{ fov: 42, near: 0.5, far: 300, position: [12, 22, 30] }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
      >
        <PerformanceMonitor
          onIncline={() => setDpr((d) => Math.min(d + 0.25, IS_TOUCH ? 1.5 : 2))}
          onDecline={() => setDpr((d) => Math.max(d - 0.25, 0.75))}
        />
        <Game />
      </Canvas>
      <Hud />
      <Dialog />
      {IS_TOUCH && <Joystick />}
      <ReportModal />
      <AuthModal />
      <StartScreen />
    </div>
  );
}
