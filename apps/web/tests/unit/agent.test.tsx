import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { AgentPanel } from "@/features/agent/agent-panel";
import {
  VoiceUnavailableError,
  type AgentPort,
  type AgentReply,
} from "@/features/agent/agent-port";
import { useAgentRequest } from "@/features/agent/use-agent-request";
import type { Proposal } from "@/features/workspace/record-view";
import { I18nProvider } from "@/i18n/i18n";

const proposal: Proposal = {
  request: "Cards please",
  requested: {
    id: "requested",
    title: "Cards",
    coverage: { shown: 3, total: 3, unit: "tasks" },
    hidden: [],
  },
};

const onProposal = vi.fn();

function setup(overrides: Partial<AgentPort> = {}) {
  const agent: AgentPort = {
    examples: [],
    propose: vi.fn(() => Promise.resolve<AgentReply>({ kind: "proposal", proposal })),
    transcribe: vi.fn(() => Promise.resolve("show cards")),
    ...overrides,
  };
  function Harness() {
    return (
      <AgentPanel agent={agent} request={useAgentRequest(agent, onProposal)} reviewing={null} />
    );
  }
  const view = render(<Harness />, { wrapper: I18nProvider });
  return { agent, ...view };
}

const box = () => screen.getByRole<HTMLTextAreaElement>("textbox");
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const type = (value: string) => fireEvent.change(box(), { target: { value } });

beforeEach(() => onProposal.mockClear());

describe("typed requests", () => {
  test("a proposal is handed over and the box is cleared", async () => {
    const { agent } = setup();
    type("  Cards please ");
    fireEvent.keyDown(box(), { key: "Enter" });
    await waitFor(() => expect(onProposal).toHaveBeenCalledWith(proposal));
    expect(agent.propose).toHaveBeenCalledWith("Cards please", expect.any(AbortSignal));
    expect(box().value).toBe("");
  });

  test("a failure keeps the request so it can be sent again", async () => {
    const propose = vi
      .fn<AgentPort["propose"]>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue({ kind: "proposal", proposal });
    setup({ propose });
    type("Cards please");
    press("Send");
    await screen.findByText(/couldn't answer/);
    expect(box().value).toBe("Cards please");
    press("Send");
    await waitFor(() => expect(onProposal).toHaveBeenCalledOnce());
  });

  test("a stopped request is ignored even if its answer arrives later", async () => {
    let answer: (reply: AgentReply) => void = () => undefined;
    setup({ propose: () => new Promise((resolve) => (answer = resolve)) });
    type("Cards please");
    press("Send");
    press("Stop");
    await act(() => {
      answer({ kind: "proposal", proposal });
      return Promise.resolve();
    });
    expect(onProposal).not.toHaveBeenCalled();
    expect(box().value).toBe("Cards please");
  });
});

describe("voice requests", () => {
  const stopTrack = vi.fn();
  const getUserMedia = vi.fn();

  class FakeRecorder {
    state = "inactive";
    mimeType = "audio/webm";
    ondataavailable?: (event: { data: Blob }) => void;
    onstop?: () => void;
    start() {
      this.state = "recording";
    }
    stop() {
      this.state = "inactive";
      this.ondataavailable?.({ data: new Blob(["sound"]) });
      this.onstop?.();
    }
  }

  beforeEach(() => {
    stopTrack.mockClear();
    getUserMedia.mockReset().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] });
    vi.stubGlobal("MediaRecorder", FakeRecorder);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia },
    });
  });

  test("the transcript can be edited before it is sent", async () => {
    const { agent } = setup();
    press("Speak");
    fireEvent.click(await screen.findByRole("button", { name: "Done" }));
    await screen.findByText("Check the text, then send it.");
    expect(stopTrack).toHaveBeenCalled();
    expect(agent.propose).not.toHaveBeenCalled();

    expect(box().value).toBe("show cards");
    type("show cards, urgent first");
    press("Send");
    await waitFor(() =>
      expect(agent.propose).toHaveBeenCalledWith("show cards, urgent first", expect.anything()),
    );
  });

  test("a discarded recording is never transcribed and releases the microphone", async () => {
    const { agent } = setup();
    press("Speak");
    await screen.findByRole("button", { name: "Done" });
    press("Discard");
    expect(document.activeElement).toBe(box());
    expect(stopTrack).toHaveBeenCalled();
    expect(agent.transcribe).not.toHaveBeenCalled();
  });

  test("discarding during the permission prompt releases a microphone granted later", async () => {
    let grant: (stream: unknown) => void = () => undefined;
    getUserMedia.mockReturnValue(new Promise((resolve) => (grant = resolve)));
    setup();
    press("Speak");
    press("Discard");
    grant({ getTracks: () => [{ stop: stopTrack }] });
    await waitFor(() => expect(stopTrack).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
  });

  test("leaving the page while recording releases the microphone", async () => {
    const { unmount } = setup();
    press("Speak");
    await screen.findByRole("button", { name: "Done" });
    unmount();
    expect(stopTrack).toHaveBeenCalled();
  });

  test.each([
    ["NotAllowedError", /blocking the microphone/],
    ["NotFoundError", /No microphone was found/],
    ["AbortError", /didn't work/],
  ])("%s is explained and typing still works", async (name, message) => {
    getUserMedia.mockRejectedValue(new DOMException("", name));
    setup();
    type("Cards");
    press("Speak");
    await screen.findByText(message);
    expect(document.activeElement).toBe(box());
    expect(box().value).toBe("Cards");
    press("Send");
    await waitFor(() => expect(onProposal).toHaveBeenCalled());
  });

  test("a browser without recording support says so", async () => {
    vi.stubGlobal("MediaRecorder", undefined);
    setup();
    press("Speak");
    expect(await screen.findByText(/can't record audio/)).toBeTruthy();
  });

  test.each([
    ["an unconnected service", new VoiceUnavailableError(), /aren't connected yet/],
    ["a failed transcription", new Error("500"), /didn't work/],
  ])("%s keeps what was already typed", async (_name, error, message) => {
    setup({ transcribe: () => Promise.reject(error) });
    type("Cards");
    press("Speak");
    fireEvent.click(await screen.findByRole("button", { name: "Done" }));
    await screen.findByText(message);
    expect(box().value).toBe("Cards");
  });
});
