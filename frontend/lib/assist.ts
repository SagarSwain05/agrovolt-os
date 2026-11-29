// Assisted session: a CSC / FPO operator temporarily acts for a farmer they
// registered (2-hour token, every request audited on the server).
import { TOKEN_KEY, USER_KEY } from './api';

const ACTOR = 'agrovolt_actor';

export function startAssist(session: { token: string; user: Record<string, unknown>; actor: { name: string } }) {
    try {
        localStorage.setItem(ACTOR, JSON.stringify({ token: localStorage.getItem(TOKEN_KEY), user: localStorage.getItem(USER_KEY), name: session.actor.name, farmer: session.user.name }));
        localStorage.setItem(TOKEN_KEY, session.token);
        localStorage.setItem(USER_KEY, JSON.stringify(session.user));
    } catch { /* storage unavailable */ }
    window.location.href = '/dashboard';
}
export function assistState(): { name: string; farmer: string } | null {
    try { const a = JSON.parse(localStorage.getItem(ACTOR) || 'null'); return a ? { name: a.name, farmer: a.farmer } : null; } catch { return null; }
}
export function endAssist() {
    try {
        const a = JSON.parse(localStorage.getItem(ACTOR) || 'null');
        if (a?.token) localStorage.setItem(TOKEN_KEY, a.token);
        if (a?.user) localStorage.setItem(USER_KEY, a.user);
        localStorage.removeItem(ACTOR);
    } catch { /* ignore */ }
    window.location.href = '/partner';
}
