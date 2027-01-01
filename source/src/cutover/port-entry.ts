import { sharedDevice } from './engine-device.ts';
import { host } from './port-host.ts';

host.device = sharedDevice;
host.shareSkins = true;
