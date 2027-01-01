import { useEffect, useRef, useState } from "react";

export type RecorderProblem = "denied" | "unsupported" | "missing" | "failed";

export type RecorderState =
  | { phase: "idle"; problem: RecorderProblem | null }
  | { phase: "starting" }
  | { phase: "recording"; stream: MediaStream; seconds: number };

export const MAX_SECONDS = 60;
/** People press "Done" while they say the last word, so that the microphone hears a moment more. */
const TAIL_MS = 300;
/** A browser that does not say when it has begun to record is taken to have begun by then. */
const LATEST_START_MS = 1_000;

interface Session {
  discarded: boolean;
  /** "Done" has been pressed. */
  isEnding?: boolean;
  recorder?: MediaRecorder;
  release: () => void;
}

/** Records from the microphone. The microphone is released as soon as recording ends, however it ends. */
export function useRecorder() {
  const [state, setState] = useState<RecorderState>({ phase: "idle", problem: null });
  const session = useRef<Session | null>(null);

  function discard() {
    const current = session.current;
    session.current = null;
    if (!current) return;
    current.discarded = true;
    if (current.recorder?.state === "recording") current.recorder.stop();
    current.release();
    setState({ phase: "idle", problem: null });
  }

  useEffect(
    () => () => {
      const current = session.current;
      if (!current) return;
      current.discarded = true;
      current.release();
    },
    [],
  );

  /** `onRecorded` receives the audio unless the recording is discarded. */
  async function start(onRecorded: (recording: Blob) => void) {
    if (session.current) return;
    // Both are missing in old browsers, and mediaDevices also on pages not served securely.
    if (!("mediaDevices" in navigator) || typeof MediaRecorder === "undefined") {
      setState({ phase: "idle", problem: "unsupported" });
      return;
    }

    const own: Session = { discarded: false, release: () => undefined };
    session.current = own;
    const fail = (problem: RecorderProblem) => {
      own.release();
      if (own.discarded) return;
      own.discarded = true;
      session.current = null;
      setState({ phase: "idle", problem });
    };

    setState({ phase: "starting" });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const stopTracks = () => stream.getTracks().forEach((track) => track.stop());
      if (own.discarded) {
        // Discarded while the permission prompt was open.
        stopTracks();
        return;
      }
      // Also if no recorder can be made for this microphone.
      own.release = stopTracks;

      const recorder = new MediaRecorder(stream);
      own.recorder = recorder;
      let seconds = 0;
      let timer: ReturnType<typeof setInterval> | undefined;
      // Only now does the page say that it listens. What is said before would be missing.
      const begin = () => {
        if (timer !== undefined || own.discarded) return;
        clearTimeout(latest);
        timer = setInterval(() => {
          seconds += 1;
          setState({ phase: "recording", stream, seconds });
          if (seconds >= MAX_SECONDS && recorder.state === "recording") recorder.stop();
        }, 1000);
        setState({ phase: "recording", stream, seconds: 0 });
      };
      const latest = setTimeout(begin, LATEST_START_MS);
      own.release = () => {
        clearTimeout(latest);
        clearInterval(timer);
        stopTracks();
      };

      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => chunks.push(event.data);
      recorder.onerror = () => fail("failed");
      recorder.onstop = () => {
        own.release();
        if (own.discarded) return;
        const recording = new Blob(chunks, { type: recorder.mimeType });
        if (recording.size === 0) {
          fail("failed");
          return;
        }
        session.current = null;
        setState({ phase: "idle", problem: null });
        onRecorded(recording);
      };
      recorder.onstart = begin;
      recorder.start();
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      if (name === "NotAllowedError") fail("denied");
      else if (name === "NotFoundError") fail("missing");
      else fail("failed");
    }
  }

  function finish() {
    const current = session.current;
    if (!current || current.isEnding) return;
    current.isEnding = true;
    setTimeout(() => {
      if (!current.discarded && current.recorder?.state === "recording") current.recorder.stop();
    }, TAIL_MS);
  }

  return {
    state,
    start: (onRecorded: (recording: Blob) => void) => void start(onRecorded),
    finish,
    discard,
  };
}
