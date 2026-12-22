// Says "someone just joined something" (a mission, a volunteer day, a club, a
// big day, a challenge, a task, an idea). The full menu opens on it: newcomer.js.
export const noteJoined = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event('woi-joined')); };
