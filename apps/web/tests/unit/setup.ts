import { cleanup, configure } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// How long to wait for something that comes. The first page of a file takes more than a second while all files run at the same time.
configure({ asyncUtilTimeout: 5000 });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
