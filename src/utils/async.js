export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Resolves with the first of `events` that fires on `target`.
export const once = (target, ...events) =>
  new Promise((resolve) => {
    const done = (event) => {
      events.forEach((name) => target.removeEventListener(name, done));
      resolve(event);
    };
    events.forEach((name) => target.addEventListener(name, done));
  });

const never = new Promise(() => {});

export const untilAborted = (signal) => (signal ? once(signal, "abort") : never);
