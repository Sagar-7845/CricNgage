// The app's one API client and server "waker", or null when no server is set.
import { createApiClient } from './client.js';
import { API_URL, apiEnabled } from './config.js';
import { createWaker } from './wake.js';

export const api = apiEnabled ? createApiClient({ baseUrl: API_URL }) : null;
export const waker = apiEnabled ? createWaker({ api }) : null;
