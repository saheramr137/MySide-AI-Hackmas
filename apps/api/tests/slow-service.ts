/**
 * Stands in for a model or a file service that takes its time: it says when it has been asked, and answers when the test lets
 * it. So a test decides what happens in between, and does not depend on how fast anything is.
 */
export function slowService() {
  let hear: () => void = () => undefined;
  let answer: (value: unknown) => void = () => undefined;
  let fail: (error: Error) => void = () => undefined;
  const calls = { count: 0 };
  return {
    calls,
    /** What the server is given. */
    ask<T>(): Promise<T> {
      calls.count += 1;
      const reply = new Promise<unknown>((resolve, reject) => {
        answer = resolve;
        fail = reject;
      });
      hear();
      return reply as Promise<T>;
    },
    /** Sends a request, does something else as soon as the service works on it, and then lets the service answer or fail. */
    async during<T>(send: () => Promise<T>, meanwhile: () => unknown, result: unknown): Promise<T> {
      const asked = new Promise<void>((resolve) => (hear = resolve));
      const response = send();
      // One that is refused at once never gets there.
      await Promise.race([asked, response]);
      await meanwhile();
      if (result instanceof Error) fail(result);
      else answer(result);
      return response;
    },
  };
}
