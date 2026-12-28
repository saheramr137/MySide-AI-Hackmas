import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from "vitest";
import { box, isBoxDownload, type BoxOptions } from "../src/integrations/box/box.js";
import { checkFiles } from "../src/modules/files/check.js";
import { ORDERS_FOLDER, REPORTS_FOLDER, startFakeBox, type FakeBox } from "./fake-box.js";

let fake: FakeBox;
let log: MockInstance<typeof console.error>;
beforeEach(async () => {
  log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  fake = await startFakeBox();
});
afterEach(() => {
  fake.stop();
  vi.restoreAllMocks();
});

const { signal } = new AbortController();
const open = (options: Partial<BoxOptions> = {}) =>
  box({
    ...{ baseUrl: fake.baseUrl, ordersFolder: ORDERS_FOLDER },
    ...{ uploadUrl: fake.uploadUrl, reportsFolder: REPORTS_FOLDER },
    isDownloadAddress: (url) => url.origin === fake.baseUrl,
    ...options,
  });
const text = (bytes: Uint8Array | null) => bytes && new TextDecoder().decode(bytes);
const read = (id: string, options?: Partial<BoxOptions>) => open(options).read(id, 1000, signal);

describe("listing", () => {
  test("has only the CSV files of the one folder, newest first", async () => {
    fake.put("first.csv", "a");
    fake.put("Second.CSV", "ab");
    fake.put("notes.txt", "a");
    fake.put("report.csv", "a", { folder: REPORTS_FOLDER });
    const { files, isPartial } = await open().list(signal);
    expect(files.map(({ name, size }) => [name, size])).toEqual([
      ["Second.CSV", 2],
      ["first.csv", 1],
    ]);
    expect(files[0]?.modifiedAt).toBe("2026-12-28T20:00:00.000Z");
    expect(isPartial).toBe(false);
  });
});

describe("reading", () => {
  test.each([true, false])(
    "gives the content, its version and checksum. Gateway follows redirects: %s",
    async (followsRedirects) => {
      fake.state.followsRedirects = followsRedirects;
      const id = fake.put("today.csv", "order_id\nعمر");
      const first = await read(id);
      expect([first.name, text(first.bytes)]).toEqual(["today.csv", "order_id\nعمر"]);
      fake.put("today.csv", "changed");
      const second = await read(id);
      expect(text(second.bytes)).toBe("changed");
      expect([second.version, second.checksum]).not.toEqual([first.version, first.checksum]);
      // Where Box sends us learns nothing about who asks.
      const followed = fake.requests.filter(({ path }) => path.startsWith("/download"));
      expect(followed).toHaveLength(followsRedirects ? 0 : 2);
      for (const { method, headers } of followed) {
        expect(method).toBe("GET");
        expect(Object.keys(headers)).not.toEqual(
          expect.arrayContaining([expect.stringMatching(/auth|cookie|token|key|referer|origin/)]),
        );
      }
    },
  );

  test("a second redirect is not followed", async () => {
    const id = fake.put("today.csv", "a");
    // Its own answer to a download is another redirect.
    fake.state.redirectTo = `${fake.baseUrl}/files/${id}/content`;
    await expect(read(id)).rejects.toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
    expect(fake.requests.filter(({ path }) => path.endsWith("/content"))).toHaveLength(2);
  });

  test("a file that changes while it is read is read as it was described", async () => {
    const id = fake.put("today.csv", "before");
    fake.state.beforeDownload = () => fake.put("today.csv", "after");
    expect(text((await read(id)).bytes)).toBe("before");
  });

  test("a file in another folder, or none, is not there", async () => {
    const elsewhere = fake.put("private.csv", "a", { folder: "1" });
    for (const id of [elsewhere, "99999", "..", "1/content", "abc"]) {
      await expect(read(id), id).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    expect(fake.requests.some(({ path }) => path.includes("content"))).toBe(false);
    expect(log).not.toHaveBeenCalled();
  });

  test("a file that is too large is not downloaded", async () => {
    const id = fake.put("large.csv", "x".repeat(1001));
    expect((await read(id)).bytes).toBeNull();
    expect(fake.requests.some(({ path }) => path.includes("content"))).toBe(false);
  });

  test("nobody is sent to an address that is not Box's own", async () => {
    const id = fake.put("today.csv", "a");
    // The real rule, which this stand-in cannot satisfy.
    const strict = { isDownloadAddress: undefined } as Partial<BoxOptions>;
    for (const address of [
      ...["http://dl.boxcloud.com/x", "https://boxcloud.com.evil.test/x", "https://evil.test/x"],
      ...["https://dl.boxcloud.com:444/x", "https://a@dl.boxcloud.com/x", "file:///etc/passwd", ""],
      ...["http://169.254.169.254/latest", fake.baseUrl, "https://evilboxcloud.com/x"],
    ]) {
      fake.state.redirectTo = address;
      await expect(read(id, strict), address).rejects.toMatchObject({
        code: "PROVIDER_UNAVAILABLE",
      });
    }
    expect(fake.requests.some(({ path }) => path.startsWith("/download"))).toBe(false);
  });

  test("Box's own addresses are accepted", () => {
    for (const address of ["https://dl.boxcloud.com/d/1/x", "https://public.boxcloud.com/x?a=b"]) {
      expect(isBoxDownload(new URL(address)), address).toBe(true);
    }
  });

  test("content that is not what was described is refused", async () => {
    const id = fake.put("today.csv", "order_id");
    fake.state.corrupts = true;
    await expect(read(id)).rejects.toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
  });
});

describe("sending a report", () => {
  const report = new TextEncoder().encode("\ufefforder_id\r\nعمر\r\n");

  test("puts it in the folder for reports, unchanged", async () => {
    await open().send?.("report.csv", report, signal);
    const [sent] = [...fake.files.values()];
    expect(sent).toMatchObject({ name: "report.csv", folder: REPORTS_FOLDER });
    expect(new Uint8Array(sent?.versions[0] ?? [])).toEqual(report);
  });

  test("again after a lost answer changes nothing, and other content under its name is refused", async () => {
    fake.state.losesAnswer = true;
    const send = open().send;
    await expect(send?.("report.csv", report, signal)).rejects.toMatchObject({
      code: "PROVIDER_UNAVAILABLE",
    });
    await send?.("report.csv", report, signal);
    expect(fake.files.size).toBe(1);
    await expect(send?.("report.csv", report.slice(5), signal)).rejects.toMatchObject({
      code: "PROVIDER_UNAVAILABLE",
    });
    expect([...fake.files.values()][0]?.versions).toHaveLength(1);
  });

  test("does not exist without an address and a folder for it", () => {
    expect(open({ uploadUrl: undefined }).send).toBeUndefined();
    expect(open({ reportsFolder: undefined }).send).toBeUndefined();
  });
});

describe("when Box cannot help", () => {
  test.each([
    [401, "PROVIDER_FORBIDDEN"],
    [403, "PROVIDER_FORBIDDEN"],
    [404, "PROVIDER_FORBIDDEN"],
    [429, "RATE_LIMITED"],
    [500, "PROVIDER_UNAVAILABLE"],
    [503, "PROVIDER_UNAVAILABLE"],
  ])("status %i is %s, and the log has only the status", async (status, code) => {
    fake.state.failure = { status, retryAfter: "7" };
    await expect(open().list(signal)).rejects.toMatchObject({
      code,
      ...(status === 429 && { retryAfterSeconds: 7 }),
    });
    expect(log.mock.calls).toEqual([[`Box failed: status ${status}`]]);
  });

  test("it does not wait for ever, and stops when the person leaves", async () => {
    fake.state.hangs = true;
    await expect(open({ timeoutMs: 50 }).list(signal)).rejects.toMatchObject({
      code: "PROVIDER_UNAVAILABLE",
    });
    expect(log.mock.calls).toEqual([["Box failed: TimeoutError"]]);
    log.mockClear();
    await expect(open().list(AbortSignal.timeout(50))).rejects.toMatchObject({
      code: "PROVIDER_UNAVAILABLE",
    });
    expect(log).not.toHaveBeenCalled();
  });

  test("an answer in another form is a failure, without its content", async () => {
    const odd = open({ baseUrl: `${fake.baseUrl}/download` });
    await expect(odd.list(signal)).rejects.toMatchObject({ code: "PROVIDER_FORBIDDEN" });
    const id = fake.put("today.csv", "a");
    fake.state.redirectTo = "https://secret.test/token";
    await expect(read(id)).rejects.toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/secret|token/);
  });
});

describe("the check of the connection", () => {
  const check = async (options?: Partial<BoxOptions>) => {
    const said: string[] = [];
    return { isWorking: await checkFiles(open(options), (line) => said.push(line)), said };
  };

  test("tries everything, names no file, and leaves one file however often it runs", async () => {
    fake.put("secret-customer.csv", "order_id");
    await check();
    const { isWorking, said } = await check();
    expect([isWorking, said.length]).toEqual([true, 3]);
    expect(said.every((line) => line.startsWith("Works: "))).toBe(true);
    expect(said.join()).not.toContain("secret");
    expect(fake.files.size).toBe(2);
  });

  test("says what fails and what could not be tried", async () => {
    expect((await check({ uploadUrl: undefined })).said).toEqual([
      expect.stringContaining("CSV files: 0"),
      expect.stringContaining("Not tried: downloading"),
      expect.stringContaining("Not tried: sending"),
    ]);
    fake.state.failure = { status: 403 };
    const { isWorking, said } = await check();
    expect(isWorking).toBe(false);
    expect(said[0]).toBe("FAILS: listing the folder for orders. PROVIDER_FORBIDDEN");
  });
});
