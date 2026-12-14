// The one public setting for the server: its address, for example https://api.example.com.
// It is NOT a secret (anyone can read it in the built app). Leave it empty and the web app
// never calls a server: everything behaves as before.

export const cleanUrl = (value) => String(value ?? '').trim().replace(/\/+$/, '');

export const API_URL = cleanUrl(import.meta.env?.VITE_API_URL);
export const apiEnabled = API_URL !== '';
