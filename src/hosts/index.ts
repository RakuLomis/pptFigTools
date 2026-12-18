import { getWpsApp } from '../wps/app';
import { MockHost } from './mock-host';
import { WpsHost } from './wps-host';
import type { HostAdapter } from './types';

export function createHost(): HostAdapter {
  const app = getWpsApp();
  return app ? new WpsHost(app) : new MockHost();
}
