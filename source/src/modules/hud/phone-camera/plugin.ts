import './camera.css';
import { plugin } from '../phone-os/plugin.ts';
import { cameraApp } from './app.ts';
import { makeCapture } from './capture.ts';
import { makeRig } from './rig.ts';

export default plugin({
  install: ({ os, hud }) => cameraApp(os, hud, { rig: () => makeRig(hud), capture: () => makeCapture(hud) }),
});
