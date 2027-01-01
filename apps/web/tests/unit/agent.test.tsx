import type { PreviewResponse } from "@myside/contracts";
import {
  failureResponse,
  fullTraysPreview,
  questionResponse,
  urgentTasksPreview as proposal,
} from "@myside/contracts/fixtures";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { AgentPanel } from "@/features/agent/agent-panel";
import { VoiceUnavailableError, type AgentPort } from "@/features/agent/agent-port";
import { useConversation } from "@/features/agent/use-conversation";
import { changeVoice } from "@/features/speech/preferences";
import { ApiError } from "@/lib/api-client";
import { createQueryClient } from "@/lib/queries";
import { I18nProvider } from "@/i18n/i18n";

const onProposal = vi.fn();

function setup(overrides: Partial<AgentPort> = {}) {
  const agent: AgentPort = {
    examples: ["Try this"],
    preview: vi.fn(() => Promise.resolve<PreviewResponse>(proposal)),
    transcribe: vi.fn(() => Promise.resolve({ text: "show cards" })),
    ...overrides,
  };
  function Harness() {
    const conversation = useConversation(agent, onProposal);
    return (
      <>
        <AgentPanel agent={agent} conversation={conversation} />
        <button onClick={() => conversation.settle("kept")}>Decide</button>
      </>
    );
  }
  const view = render(
    <QueryClientProvider client={createQueryClient()}>
      <Harness />
    </QueryClientProvider>,
    { wrapper: I18nProvider },
  );
  return { agent, ...view };
}

const box = () => screen.getByRole<HTMLTextAreaElement>("textbox");
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const type = (value: string) => fireEvent.change(box(), { target: { value } });

beforeEach(() => onProposal.mockClear());

describe("typed requests", () => {
  test("a proposal is handed over and its decision is recorded in the conversation", async () => {
    const { agent } = setup();
    type("  Cards please ");
    fireEvent.keyDown(box(), { key: "Enter" });
    await waitFor(() => expect(onProposal).toHaveBeenCalledWith("Cards please", proposal));
    expect(agent.preview).toHaveBeenCalledWith(
      { request: "Cards please", answersPreviewId: undefined },
      expect.any(AbortSignal),
    );
    expect(box().value).toBe("");
    expect(screen.getByText("Safe to keep")).toBeTruthy();
    press("Decide");
    expect(screen.getByText("You kept a view from this preview.")).toBeTruthy();
  });

  test("a risky proposal says so, and that a safer version exists", async () => {
    setup({ preview: () => Promise.resolve(fullTraysPreview) });
    type("Only show full batches");
    press("Send");
    expect(await screen.findByText(/would hide 2 units\. There's a safer version/)).toBeTruthy();
    expect(screen.getByText("Can't be kept")).toBeTruthy();
  });

  test("a question can be answered with one press, and the answer refers to it", async () => {
    const preview = vi
      .fn<AgentPort["preview"]>()
      .mockResolvedValueOnce(questionResponse)
      .mockResolvedValue(proposal);
    setup({ preview });
    type("Help");
    press("Send");
    fireEvent.click(await screen.findByRole("button", { name: "Only show full batches" }));
    await waitFor(() => expect(onProposal).toHaveBeenCalledOnce());
    expect(preview).toHaveBeenLastCalledWith(
      { request: "Only show full batches", answersPreviewId: "preview-question" },
      expect.anything(),
    );
  });

  test("a typed answer refers to the question too, and only that one", async () => {
    const preview = vi
      .fn<AgentPort["preview"]>()
      .mockResolvedValueOnce(questionResponse)
      .mockResolvedValue(failureResponse);
    setup({ preview });
    for (const text of ["Help", "6", "Something else"]) {
      type(text);
      press("Send");
      await waitFor(() => expect(screen.queryByRole("button", { name: "Stop" })).toBeNull());
    }
    expect(preview.mock.calls.map(([query]) => query.answersPreviewId)).toEqual([
      undefined,
      "preview-question",
      undefined,
    ]);
  });

  test("an answer that comes too late says that the whole request is needed", async () => {
    setup({
      preview: vi
        .fn<AgentPort["preview"]>()
        .mockResolvedValueOnce(questionResponse)
        .mockRejectedValue(new ApiError(410, "PREVIEW_EXPIRED", "Too old")),
    });
    type("Help");
    press("Send");
    await screen.findByRole("button", { name: "Only show full batches" });
    type("6");
    press("Send");
    expect(await screen.findByText(/too old to answer/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  test("a request that cannot be met is explained, with examples that can", async () => {
    setup({ preview: () => Promise.resolve(failureResponse) });
    type("Play music");
    press("Send");
    await screen.findByText(/can't show that yet/);
    expect(screen.getByRole("button", { name: "Try this" })).toBeTruthy();
    expect(onProposal).not.toHaveBeenCalled();
  });

  test.each([
    [40, /Wait a minute/],
    [3600, /for today/],
  ])("too many requests, with %i seconds to wait, are explained", async (seconds, message) => {
    const preview = vi
      .fn<AgentPort["preview"]>()
      .mockRejectedValueOnce(new ApiError(429, "RATE_LIMITED", "Later", seconds))
      .mockResolvedValue(failureResponse);
    setup({ preview });
    type("Show cards");
    press("Send");
    await screen.findByText(message);
    press("Try again");
    await screen.findByText(/can't show that yet/);
    expect(preview.mock.calls[1]?.[0].request).toBe("Show cards");
  });

  test("a request that did not get through can be sent again", async () => {
    const preview = vi
      .fn<AgentPort["preview"]>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(proposal);
    setup({ preview });
    type("Cards please");
    press("Send");
    await screen.findByText(/couldn't reach the agent/);
    press("Try again");
    await waitFor(() => expect(onProposal).toHaveBeenCalledWith("Cards please", proposal));
  });

  test("a stopped request returns to the box and its late answer is ignored", async () => {
    let answer: (response: PreviewResponse) => void = () => undefined;
    setup({ preview: () => new Promise((resolve) => (answer = resolve)) });
    type("Cards please");
    press("Send");
    press("Stop");
    await act(() => {
      answer(proposal);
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
    onstart?: () => void;
    onstop?: () => void;
    start() {
      this.state = "recording";
      this.onstart?.();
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
    expect(agent.preview).not.toHaveBeenCalled();

    expect(box().value).toBe("show cards");
    type("show cards, urgent first");
    press("Send");
    await waitFor(() =>
      expect(agent.preview).toHaveBeenCalledWith(
        { request: "show cards, urgent first", answersPreviewId: undefined },
        expect.anything(),
      ),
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
    // Focus follows in an effect, just after the message appears.
    await waitFor(() => expect(document.activeElement).toBe(box()));
    expect(box().value).toBe("Cards");
    press("Send");
    await waitFor(() => expect(onProposal).toHaveBeenCalled());
  });

  test("nobody records in vain on a server that cannot hear", async () => {
    setup({ canHear: false });
    press("Speak");
    expect(await screen.findByText(/aren't connected on this server/)).toBeTruthy();
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  test("a microphone that cannot be recorded from is released, and typing still works", async () => {
    vi.stubGlobal(
      "MediaRecorder",
      class {
        constructor() {
          throw new DOMException("", "NotSupportedError");
        }
      },
    );
    setup();
    press("Speak");
    await screen.findByText(/didn't work/);
    expect(stopTrack).toHaveBeenCalled();
  });

  test("turning a recording into text can be stopped, and what comes later is ignored", async () => {
    let hear: (heard: { text: string }) => void = () => undefined;
    let signal: AbortSignal | undefined;
    setup({
      transcribe: (_recording, own) => {
        signal = own;
        return new Promise((resolve) => (hear = resolve));
      },
    });
    type("Cards");
    press("Speak");
    fireEvent.click(await screen.findByRole("button", { name: "Done" }));
    await screen.findByText("Turning your recording into text…");
    press("Stop, and forget this recording");
    expect(signal?.aborted).toBe(true);
    await act(async () => {
      hear({ text: "show cards" });
      await Promise.resolve();
    });
    expect(box().value).toBe("Cards");
    expect(screen.queryByText("Check the text, then send it.")).toBeNull();
    expect(document.activeElement).toBe(box());
    press("Send");
    await waitFor(() => expect(onProposal).toHaveBeenCalled());
  });

  test("the page listens only once the microphone is recorded, and a moment longer than asked", async () => {
    let begin: () => void = () => undefined;
    const stop = vi.fn();
    vi.stubGlobal(
      "MediaRecorder",
      class extends FakeRecorder {
        override start() {
          this.state = "recording";
          begin = () => this.onstart?.();
        }
        override stop() {
          stop();
          super.stop();
        }
      },
    );
    const { agent } = setup();
    press("Speak");
    await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
    await act(() => Promise.resolve());
    expect(screen.queryByText("Listening")).toBeNull();
    act(() => begin());
    await screen.findByText("Listening");

    vi.useFakeTimers({ shouldAdvanceTime: false });
    try {
      press("Done");
      press("Done");
      act(() => void vi.advanceTimersByTime(200));
      // Still saying the last word.
      expect(stop).not.toHaveBeenCalled();
      act(() => void vi.advanceTimersByTime(200));
      expect(stop).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
    await waitFor(() => expect(agent.transcribe).toHaveBeenCalledTimes(1));
  });

  test("leaving in that moment sends nothing", async () => {
    const { agent, unmount } = setup();
    press("Speak");
    fireEvent.click(await screen.findByRole("button", { name: "Done" }));
    unmount();
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(stopTrack).toHaveBeenCalled();
    expect(agent.transcribe).not.toHaveBeenCalled();
  });

  describe("the language that somebody speaks", () => {
    const spokenIn = (agent: AgentPort) =>
      vi.mocked(agent.transcribe).mock.calls.map(([, , language]) => language);
    const record = async () => {
      press("Speak");
      fireEvent.click(await screen.findByRole("button", { name: "Done" }));
      await screen.findByText(/^Check the text/);
    };
    beforeEach(() => changeVoice({ speaks: null }));

    test("can be both until they say which, and is remembered", async () => {
      const { agent, unmount } = setup({ canHear: true });
      const choice = () =>
        screen.getByRole<HTMLSelectElement>("combobox", { name: "Language you speak" });
      expect([choice().value, [...choice().options].map(({ text }) => text)]).toEqual([
        "mixed",
        ["Egyptian Arabic", "English", "Arabic and English"],
      ]);
      await record();
      fireEvent.change(choice(), { target: { value: "ar-EG" } });
      await record();
      expect(spokenIn(agent)).toEqual(["mixed", "ar-EG"]);
      unmount();
      const again = setup({ canHear: true });
      await record();
      expect(spokenIn(again.agent)).toEqual(["ar-EG"]);
    });

    test("is not asked where nothing can hear it", () => {
      setup({ canHear: false });
      expect(screen.queryByRole("combobox")).toBeNull();
    });
  });

  test("words that were hard to hear are named, until somebody has put them right", async () => {
    setup({
      transcribe: () => Promise.resolve({ text: "profit by sails", unsure: ["sails"] }),
    });
    press("Speak");
    fireEvent.click(await screen.findByRole("button", { name: "Done" }));
    await screen.findByText(
      "Check the text, then send it. These words were hard to hear: “sails”.",
    );
    type("profit by sales");
    expect(screen.getByText("Check the text, then send it.")).toBeTruthy();
  });

  test("a browser without recording support says so", async () => {
    vi.stubGlobal("MediaRecorder", undefined);
    setup();
    press("Speak");
    expect(await screen.findByText(/can't record audio/)).toBeTruthy();
  });

  test.each([
    ["an unconnected service", new VoiceUnavailableError(), /aren't connected on this server/],
    ["a failed transcription", new Error("500"), /didn't work/],
    ["too many recordings", new ApiError(429, "RATE_LIMITED", "Later"), /too many recordings/],
  ])("%s keeps what was already typed", async (_name, error, message) => {
    setup({ transcribe: () => Promise.reject(error) });
    type("Cards");
    press("Speak");
    fireEvent.click(await screen.findByRole("button", { name: "Done" }));
    await screen.findByText(message);
    expect(box().value).toBe("Cards");
  });
});
