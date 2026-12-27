/** Every worker has its own pair of servers, so tests that run at the same time share nothing. */
export const WORKERS = process.env.CI ? 2 : 4;
export const apiPort = (worker: number) => 4200 + worker;
export const vitePort = (worker: number) => 5200 + worker;
