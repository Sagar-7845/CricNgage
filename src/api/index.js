// The app's one API client, or null when no server is set.
import { createApiClient } from './client.js';
import { API_URL, apiEnabled } from './config.js';

export const api = apiEnabled ? createApiClient({ baseUrl: API_URL }) : null;
