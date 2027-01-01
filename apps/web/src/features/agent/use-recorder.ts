import { useEffect, useRef, useState } from "react";

export type RecorderProblem = "denied" | "unsupported" | "missing" | "failed";

export type RecorderState =
  | { phase: "idle"; problem: RecorderProblem | null }
  | { phase: "starting" }
  | { phase: "recording"; stream: MediaStream; seconds: number };

export const MAX_SECONDS = 60;

interface Session {
  discarded: boolean;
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
      const timer = setInterval(() => {
        seconds += 1;
        setState({ phase: "recording", stream, seconds });
        if (seconds >= MAX_SECONDS && recorder.state === "recording") recorder.stop();
      }, 1000);
      own.release = () => {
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
      recorder.start();
      setState({ phase: "recording", stream, seconds: 0 });
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      if (name === "NotAllowedError") fail("denied");
      else if (name === "NotFoundError") fail("missing");
      else fail("failed");
    }
  }

  function finish() {
    const recorder = session.current?.recorder;
    if (recorder?.state === "recording") recorder.stop();
  }

  return {
    state,
    start: (onRecorded: (recording: Blob) => void) => void start(onRecorded),
    finish,
    discard,
  };
}
