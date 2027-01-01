import type { FakeWorkOS, Member } from "./fake-workos.js";

export interface Answer {
  status: number;
  location: string | null;
  set: string[];
  body: unknown;
}

/** A browser that meets the real routes and the stand-in for WorkOS. It keeps cookies and does not follow redirects. */
export function browserAt(url: string, workos: FakeWorkOS) {
  const cookies = new Map<string, string>();
  const send = async (
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<Answer> => {
    const response = await fetch(url + path, {
      ...{ method, redirect: "manual" },
      headers: {
        cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; "),
        "content-type": typeof body === "string" ? "text/csv" : "application/json",
        ...headers,
      },
      ...(body !== undefined && { body: typeof body === "string" ? body : JSON.stringify(body) }),
    });
    const set = response.headers.getSetCookie();
    for (const line of set) {
      const [, name = "", value = ""] = /^([^=]+)=([^;]*)/.exec(line) ?? [];
      if (value) cookies.set(name, value);
      else cookies.delete(name);
    }
    const text = await response.text();
    const isJson = response.headers.get("content-type")?.includes("json");
    return {
      ...{ status: response.status, location: response.headers.get("location"), set },
      body: (isJson ? JSON.parse(text) : text) as unknown,
    };
  };
  return {
    cookies,
    send,
    get: (path: string) => send("GET", path),
    post: (path: string, body: unknown) => send("POST", path, body),
    delete: (path: string) => send("DELETE", path),
    /** Goes to the page of WorkOS and proves there who one is. Returns the address to which that page leads back. */
    async begin(member: Member, screen: "sign-in" | "sign-up" = "sign-in"): Promise<string> {
      const { location } = await send("GET", `/api/session/${screen}`);
      if (!location?.includes("/user_management/authorize?")) return location ?? "";
      if (workos.isStopped(location, member)) throw new Error("Stopped on the page of WorkOS");
      return `/api/session/callback?${new URLSearchParams(workos.approve(location, member)).toString()}`;
    },
    async signIn(member: Member): Promise<Answer> {
      return send("GET", await this.begin(member));
    },
    async register(member: Member): Promise<Answer> {
      return send("GET", await this.begin(member, "sign-up"));
    },
  };
}
export type Browser = ReturnType<typeof browserAt>;
