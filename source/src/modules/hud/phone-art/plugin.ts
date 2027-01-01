import { plugin } from '../phone-os/plugin.ts';
import { registerArt } from './index.ts';

export default plugin({
  order: 1,
  install({ os }) { registerArt(os.phone.messages); },
});
