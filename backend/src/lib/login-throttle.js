export class LoginThrottle {
  constructor({
    windowMs = 15 * 60 * 1000,
    maxAttempts = 5,
    maxEntries = 10_000,
    now = () => Date.now(),
  } = {}) {
    this.windowMs = windowMs;
    this.maxAttempts = maxAttempts;
    this.maxEntries = maxEntries;
    this.now = now;
    this.attempts = new Map();
  }

  #normalizeKey(username) {
    return username.toLocaleLowerCase('en-US');
  }

  #pruneExpired(currentTime) {
    for (const [key, state] of this.attempts) {
      const expiredWindow = currentTime - state.windowStartedAt >= this.windowMs;
      const expiredLock = !state.lockedUntil || state.lockedUntil <= currentTime;
      if (expiredWindow && expiredLock) {
        this.attempts.delete(key);
      }
    }
  }

  isLocked(username) {
    const key = this.#normalizeKey(username);
    const currentTime = this.now();
    const state = this.attempts.get(key);
    if (!state) return false;
    if (state.lockedUntil > currentTime) return true;
    if (currentTime - state.windowStartedAt >= this.windowMs) {
      this.attempts.delete(key);
    }
    return false;
  }

  recordFailure(username) {
    const key = this.#normalizeKey(username);
    const currentTime = this.now();
    let state = this.attempts.get(key);
    if (state && currentTime - state.windowStartedAt >= this.windowMs && state.lockedUntil <= currentTime) {
      this.attempts.delete(key);
      state = undefined;
    }

    if (!state && this.attempts.size >= this.maxEntries) {
      this.#pruneExpired(currentTime);
      if (this.attempts.size >= this.maxEntries) {
        const oldestKey = this.attempts.keys().next().value;
        if (oldestKey !== undefined) this.attempts.delete(oldestKey);
      }
    }

    state ??= { failures: 0, windowStartedAt: currentTime, lockedUntil: 0 };
    state.failures += 1;
    if (state.failures >= this.maxAttempts) {
      state.lockedUntil = currentTime + this.windowMs;
    }
    this.attempts.set(key, state);
    return state;
  }

  reset(username) {
    this.attempts.delete(this.#normalizeKey(username));
  }

  get size() {
    return this.attempts.size;
  }
}
