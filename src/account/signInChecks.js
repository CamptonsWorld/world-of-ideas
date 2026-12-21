// Checks for Your data > Sign-in details, kept apart so tests can run them.
export const passwordProblem = (password, again) => {
    if (password.length < 6) return 'Use at least 6 characters.';
    if (password !== again) return 'The two passwords don’t match.';
    return '';
};

export const emailProblem = (email, current) => {
    const e = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return 'Enter an email address like name@example.com.';
    if (current && e === String(current).toLowerCase()) return 'That is already your email.';
    return '';
};
