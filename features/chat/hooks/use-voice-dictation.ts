"use client";

import { useEffect, useRef, useState } from "react";

import {
  rememberDetectedLanguage,
  rememberManualLanguage,
  resolveFallbackLanguage,
} from "../lib/tinyasr-language";
import {
  TINYASR_WORKLET_URL,
  fetchTinyAsrAsset,
  fetchTinyAsrManifest,
  loadTinyAsrWasm,
  resolveLanguageModel,
  resolveSileroVad,
  resolveTinyLid,
  type TinyAsrManifestEntry,
} from "../lib/tinyasr-models";
import {
  TINYASR_DETECTION_CHECKPOINTS,
  TINYASR_FINAL_DETECTION_MIN_PROBABILITY,
  TINYASR_MAX_REPLAY_SAMPLES,
  TINYASR_SAMPLE_RATE,
  applyTinyAsrEvents,
  createTranscriptState,
  getTranscriptText,
  type TinyAsrDownloadProgress,
  type TinyAsrEvent,
  type TranscriptState,
  type VoiceDetectionStatus,
  type VoiceError,
  type VoiceLanguage,
  type VoiceLanguageSelection,
  type VoiceStatus,
} from "../lib/tinyasr-protocol";
import { TinyAsrWorkerClient } from "../lib/tinyasr-worker-client";

const RAW_AUDIO_CONSTRAINTS: MediaStreamConstraints = {
  audio: {
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
  },
};

const PROCESSED_AUDIO_CONSTRAINTS: MediaStreamConstraints = {
  audio: true,
};

const SILENCE_WINDOW_SAMPLES = 2 * 16000;
const SILENCE_PEAK_THRESHOLD = 0.001;

interface VoiceCapture {
  id: number;
  stream: MediaStream;
  context: AudioContext;
  source: MediaStreamAudioSourceNode;
  node: AudioWorkletNode;
  analyser: AnalyserNode;
  silentGain: GainNode;
  raw: boolean;
  heardSamples: number;
  peak: number;
  restarting: boolean;
}

export interface UseVoiceDictationOptions {
  onFinalTranscript: (text: string) => void;
  onBeforeStart?: () => void;
}

export interface VoiceDictationController {
  status: VoiceStatus;
  language: VoiceLanguageSelection;
  setLanguage: (language: VoiceLanguageSelection) => void;
  activeLanguage: VoiceLanguage | null;
  detectionStatus: VoiceDetectionStatus;
  detectedLanguage: VoiceLanguage | null;
  analyser: AnalyserNode | null;
  partialText: string;
  progress: TinyAsrDownloadProgress | null;
  progressLabel: string | null;
  error: VoiceError | null;
  isBusy: boolean;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  cancel: () => Promise<void>;
  retry: () => Promise<void>;
  dismissError: () => void;
}

function stopMediaStream(stream: MediaStream | null | undefined): void {
  if (!stream) return;
  try {
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // Ignore a track that was already stopped by the browser.
      }
    });
  } catch {
    // Ignore unavailable mock/legacy stream implementations.
  }
}

function disposeCapture(capture: VoiceCapture): void {
  try {
    capture.node.port.onmessage = null;
    capture.node.port.close?.();
  } catch {
    // Ignore teardown failures on partially initialized audio nodes.
  }
  try {
    capture.source.disconnect();
  } catch {
    // Ignore already-disconnected source nodes.
  }
  try {
    capture.node.disconnect();
  } catch {
    // Ignore already-disconnected worklet nodes.
  }
  try {
    capture.analyser.disconnect();
  } catch {
    // Ignore already-disconnected analyser nodes.
  }
  try {
    capture.silentGain.disconnect();
  } catch {
    // Ignore already-disconnected silent gain nodes.
  }
  stopMediaStream(capture.stream);
  try {
    const closing = capture.context.close();
    if (closing && typeof closing.catch === "function") {
      void closing.catch(() => undefined);
    }
  } catch {
    // Ignore invalid/closed audio contexts.
  }
}

function languageLabel(language: VoiceLanguage): string {
  return language === "hi" ? "Hindi" : "English";
}

function isVoiceDictationSupported(): boolean {
  if (typeof window === "undefined") return false;
  if (window.isSecureContext === false) return false;
  if (!navigator.mediaDevices?.getUserMedia) return false;
  if (typeof AudioContext === "undefined") return false;
  if (typeof AudioWorkletNode === "undefined") return false;
  if (typeof Worker === "undefined") return false;
  if (typeof WebAssembly === "undefined") return false;
  if (typeof WebAssembly.validate !== "function") return false;
  if (typeof DecompressionStream === "undefined") return false;
  return true;
}

function microphoneError(error: unknown): VoiceError {
  const name =
    error && typeof error === "object" && "name" in error
      ? String(error.name)
      : "";

  if (name === "NotAllowedError" || name === "SecurityError") {
    return {
      kind: "permission",
      message:
        "Microphone permission was denied. Allow microphone access in your browser and try again.",
    };
  }
  if (name === "NotFoundError") {
    return {
      kind: "microphone",
      message: "No microphone was found on this device.",
    };
  }
  if (name === "NotReadableError" || name === "AbortError") {
    return {
      kind: "microphone",
      message:
        "Could not access the microphone. It may be in use by another app.",
    };
  }
  return {
    kind: "microphone",
    message: "Could not access the microphone.",
  };
}

export function useVoiceDictation(
  options: UseVoiceDictationOptions,
): VoiceDictationController {
  const onFinalTranscriptRef = useRef(options.onFinalTranscript);
  const onBeforeStartRef = useRef(options.onBeforeStart);

  const [status, setStatus] = useState<VoiceStatus>("idle");
  const [language, setLanguageState] =
    useState<VoiceLanguageSelection>("auto");
  const [activeLanguage, setActiveLanguage] = useState<VoiceLanguage | null>(
    null,
  );
  const [detectionStatus, setDetectionStatus] =
    useState<VoiceDetectionStatus>("idle");
  const [detectedLanguage, setDetectedLanguage] =
    useState<VoiceLanguage | null>(null);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [partialText, setPartialText] = useState("");
  const [progress, setProgress] = useState<TinyAsrDownloadProgress | null>(
    null,
  );
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [error, setError] = useState<VoiceError | null>(null);

  const statusRef = useRef<VoiceStatus>("idle");
  const languageRef = useRef<VoiceLanguageSelection>("auto");
  const activeLanguageRef = useRef<VoiceLanguage | null>(null);
  const sessionActiveRef = useRef(false);
  const operationIdRef = useRef(0);
  const workerClientRef = useRef<TinyAsrWorkerClient | null>(null);
  const workerReadyRef = useRef(false);
  const runtimeVersionRef = useRef(0);
  const loadedModelRef = useRef<{
    language: VoiceLanguage;
    fileName: string;
  } | null>(null);
  const tinylidLoadedRef = useRef(false);
  const vadLoadedRef = useRef(false);
  const manifestRef = useRef<TinyAsrManifestEntry[] | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const captureRef = useRef<VoiceCapture | null>(null);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const captureIdRef = useRef(0);
  const transcriptRef = useRef<TranscriptState>(createTranscriptState());
  const replayBufferRef = useRef<Float32Array[]>([]);
  const replaySamplesRef = useRef(0);
  const nextCheckpointIndexRef = useRef(0);
  const detectionInFlightRef = useRef(false);
  const detectionTokenRef = useRef(0);
  const autoLanguageConfirmedRef = useRef(false);
  const switchingRef = useRef(false);
  const switchTokenRef = useRef(0);
  const switchQueueRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    onFinalTranscriptRef.current = options.onFinalTranscript;
    onBeforeStartRef.current = options.onBeforeStart;
  }, [options.onBeforeStart, options.onFinalTranscript]);

  useEffect(
    () => () => {
      operationIdRef.current += 1;
      detectionTokenRef.current += 1;
      switchTokenRef.current += 1;
      switchingRef.current = false;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;

      const capture = captureRef.current;
      captureRef.current = null;
      const activeStream = activeStreamRef.current;
      activeStreamRef.current = null;
      if (capture) {
        disposeCapture(capture);
        if (activeStream && activeStream !== capture.stream) {
          stopMediaStream(activeStream);
        }
      } else {
        stopMediaStream(activeStream);
      }

      const client = workerClientRef.current;
      workerClientRef.current = null;
      client?.terminate();
      workerReadyRef.current = false;
      loadedModelRef.current = null;
      runtimeVersionRef.current = 0;
      tinylidLoadedRef.current = false;
      vadLoadedRef.current = false;
      sessionActiveRef.current = false;
      replayBufferRef.current = [];
      replaySamplesRef.current = 0;
      transcriptRef.current = createTranscriptState();
    },
    [],
  );

  function updateStatus(next: VoiceStatus) {
    statusRef.current = next;
    setStatus(next);
  }

  function resetTranscript() {
    transcriptRef.current = createTranscriptState();
    setPartialText("");
  }

  function clearReplayBuffer() {
    replayBufferRef.current = [];
    replaySamplesRef.current = 0;
  }

  function resetDetectionState() {
    detectionTokenRef.current += 1;
    detectionInFlightRef.current = false;
    nextCheckpointIndexRef.current = 0;
    autoLanguageConfirmedRef.current = false;
    setDetectedLanguage(null);
  }

  function resetWorker() {
    const client = workerClientRef.current;
    workerClientRef.current = null;
    client?.terminate();
    workerReadyRef.current = false;
    runtimeVersionRef.current = 0;
    loadedModelRef.current = null;
    tinylidLoadedRef.current = false;
    vadLoadedRef.current = false;
    sessionActiveRef.current = false;
    switchTokenRef.current += 1;
    switchingRef.current = false;
  }

  function stopCapture() {
    const capture = captureRef.current;
    captureRef.current = null;
    const activeStream = activeStreamRef.current;
    activeStreamRef.current = null;
    if (capture) {
      disposeCapture(capture);
      if (activeStream && activeStream !== capture.stream) {
        stopMediaStream(activeStream);
      }
    } else {
      stopMediaStream(activeStream);
    }
    setAnalyser(null);
  }

  function handleWorkerEvents(events: TinyAsrEvent[]) {
    if (
      statusRef.current !== "listening" &&
      statusRef.current !== "finalizing"
    ) {
      return;
    }
    const next = applyTinyAsrEvents(transcriptRef.current, events);
    transcriptRef.current = next;
    setPartialText(getTranscriptText(next));
  }

  function handleWorkerFailure(message: string) {
    if (
      statusRef.current !== "listening" &&
      statusRef.current !== "finalizing"
    ) {
      return;
    }
    operationIdRef.current += 1;
    detectionTokenRef.current += 1;
    detectionInFlightRef.current = false;
    stopCapture();
    resetTranscript();
    clearReplayBuffer();
    setProgress(null);
    setProgressLabel(null);
    setActiveLanguage(null);
    activeLanguageRef.current = null;
    setDetectionStatus("idle");
    resetWorker();
    setError({ kind: "recognition", message });
    updateStatus("error");
  }

  function getWorkerClient(): TinyAsrWorkerClient {
    if (workerClientRef.current) return workerClientRef.current;
    const client = new TinyAsrWorkerClient();
    client.onEvents = handleWorkerEvents;
    client.onError = handleWorkerFailure;
    workerClientRef.current = client;
    return client;
  }

  function appendReplayChunk(pcm: Float32Array) {
    const remaining = TINYASR_MAX_REPLAY_SAMPLES - replaySamplesRef.current;
    if (remaining <= 0) return;
    const copy =
      remaining >= pcm.length ? pcm.slice() : pcm.slice(0, remaining);
    if (copy.length === 0) return;
    replayBufferRef.current.push(copy);
    replaySamplesRef.current += copy.length;
  }

  function concatReplayPcm(): Float32Array {
    const output = new Float32Array(replaySamplesRef.current);
    let offset = 0;
    for (const chunk of replayBufferRef.current) {
      output.set(chunk, offset);
      offset += chunk.length;
    }
    return output;
  }

  function scheduleDetection() {
    if (languageRef.current !== "auto") return;
    if (statusRef.current !== "listening") return;
    if (switchingRef.current || detectionInFlightRef.current) return;

    const checkpoint =
      TINYASR_DETECTION_CHECKPOINTS[nextCheckpointIndexRef.current];
    if (!checkpoint) return;
    if (
      replaySamplesRef.current <
      checkpoint.seconds * TINYASR_SAMPLE_RATE
    ) {
      return;
    }

    const client = workerClientRef.current;
    if (!client) return;
    const pcm = concatReplayPcm();
    if (pcm.length === 0) return;

    const token = ++detectionTokenRef.current;
    const operationId = operationIdRef.current;
    detectionInFlightRef.current = true;
    if (!autoLanguageConfirmedRef.current) {
      setDetectionStatus("detecting");
    }

    void client
      .detectLanguage(pcm.buffer as ArrayBuffer)
      .then((result) => {
        if (
          token !== detectionTokenRef.current ||
          operationId !== operationIdRef.current
        ) {
          return;
        }
        detectionInFlightRef.current = false;
        nextCheckpointIndexRef.current += 1;

        if (
          statusRef.current !== "listening" ||
          languageRef.current !== "auto"
        ) {
          return;
        }
        if (!result.detected || !result.language) {
          scheduleDetection();
          return;
        }
        if (result.probability < checkpoint.minProbability) {
          scheduleDetection();
          return;
        }

        autoLanguageConfirmedRef.current = true;
        setDetectedLanguage(result.language);
        setDetectionStatus("detected");
        rememberDetectedLanguage(result.language);

        if (
          result.language !== activeLanguageRef.current ||
          !sessionActiveRef.current
        ) {
          void enqueueModelSwitch(result.language, operationId);
        } else {
          scheduleDetection();
        }
      })
      .catch(() => {
        if (
          token !== detectionTokenRef.current ||
          operationId !== operationIdRef.current
        ) {
          return;
        }
        detectionInFlightRef.current = false;
        nextCheckpointIndexRef.current += 1;
        scheduleDetection();
      });
  }

  function enqueueModelSwitch(
    targetLanguage: VoiceLanguage,
    operationId: number,
  ): Promise<void> {
    const next = switchQueueRef.current
      .catch(() => undefined)
      .then(() => performModelSwitch(targetLanguage, operationId));
    switchQueueRef.current = next.catch(() => undefined);
    return next;
  }

  async function performModelSwitch(
    targetLanguage: VoiceLanguage,
    operationId: number,
  ): Promise<void> {
    if (operationId !== operationIdRef.current) return;
    if (
      statusRef.current !== "listening" &&
      statusRef.current !== "finalizing"
    ) {
      return;
    }
    if (
      activeLanguageRef.current === targetLanguage &&
      sessionActiveRef.current
    ) {
      if (statusRef.current === "listening") scheduleDetection();
      return;
    }

    const switchToken = ++switchTokenRef.current;
    switchingRef.current = true;
    setProgress({ loaded: 0, total: null });
    setProgressLabel(`Preparing ${languageLabel(targetLanguage)} model`);

    try {
      const client = workerClientRef.current;
      if (!client) throw new Error("TinyASR worker is not available.");

      await client.cancelSession();
      sessionActiveRef.current = false;
      if (operationId !== operationIdRef.current) return;

      const signal = abortControllerRef.current?.signal;
      let manifest = manifestRef.current;
      if (!manifest) {
        manifest = await fetchTinyAsrManifest({ signal });
        manifestRef.current = manifest;
      }
      if (operationId !== operationIdRef.current) return;

      const runtimeVersion = runtimeVersionRef.current;
      const speechModel = resolveLanguageModel(
        manifest,
        targetLanguage,
        runtimeVersion,
      );
      let vadGz: ArrayBuffer | undefined;
      if (!vadLoadedRef.current) {
        const vadModel = resolveSileroVad(manifest, runtimeVersion);
        setProgressLabel("Downloading speech detector");
        setProgress({ loaded: 0, total: null });
        vadGz = await fetchTinyAsrAsset(
          vadModel.url,
          vadModel.version,
          runtimeVersion,
          {
            signal,
            onProgress: (nextProgress) => {
              if (operationId === operationIdRef.current) {
                setProgress(nextProgress);
              }
            },
          },
        );
        if (operationId !== operationIdRef.current) return;
      }

      setProgressLabel(`Downloading ${languageLabel(targetLanguage)} model`);
      setProgress({ loaded: 0, total: null });
      const modelGz = await fetchTinyAsrAsset(
        speechModel.url,
        speechModel.version,
        runtimeVersion,
        {
          signal,
          onProgress: (nextProgress) => {
            if (operationId === operationIdRef.current) {
              setProgress(nextProgress);
            }
          },
        },
      );
      if (operationId !== operationIdRef.current) return;

      setProgressLabel(`Loading ${languageLabel(targetLanguage)} model`);
      await client.loadModel(
        targetLanguage,
        speechModel.fileName,
        modelGz,
        vadGz,
      );
      if (operationId !== operationIdRef.current) return;
      vadLoadedRef.current = true;
      loadedModelRef.current = {
        language: targetLanguage,
        fileName: speechModel.fileName,
      };

      await client.startSession(targetLanguage);
      if (operationId !== operationIdRef.current) return;
      sessionActiveRef.current = true;
      activeLanguageRef.current = targetLanguage;
      setActiveLanguage(targetLanguage);

      resetTranscript();
      for (const chunk of replayBufferRef.current) {
        client.sendAudio(chunk.slice().buffer as ArrayBuffer);
      }

      if (operationId === operationIdRef.current) {
        if (statusRef.current === "listening") scheduleDetection();
      }
    } catch (caught) {
      if (operationId !== operationIdRef.current) return;
      stopCapture();
      sessionActiveRef.current = false;
      activeLanguageRef.current = null;
      resetTranscript();
      clearReplayBuffer();
      resetWorker();
      setProgress(null);
      setProgressLabel(null);
      setActiveLanguage(null);
      setDetectionStatus("idle");
      setError({
        kind: "model-download",
        message:
          caught instanceof Error
            ? caught.message
            : "Could not switch the TinyASR language model.",
      });
      updateStatus("error");
    } finally {
      if (switchTokenRef.current === switchToken) {
        switchingRef.current = false;
      }
      if (operationId === operationIdRef.current) {
        setProgress(null);
        setProgressLabel(null);
      }
    }
  }

  function handleCaptureChunk(
    capture: VoiceCapture,
    data: unknown,
    operationId: number,
  ) {
    if (captureRef.current !== capture) return;
    if (operationId !== operationIdRef.current) return;

    const pcm =
      data instanceof Float32Array
        ? data
        : new Float32Array(data as ArrayLike<number>);
    if (pcm.length === 0) return;

    let peak = 0;
    for (let index = 0; index < pcm.length; index += 1) {
      const value = Math.abs(pcm[index]);
      if (value > peak) peak = value;
    }
    capture.peak = Math.max(capture.peak, peak);
    capture.heardSamples += pcm.length;

    if (
      capture.raw &&
      capture.heardSamples >= SILENCE_WINDOW_SAMPLES &&
      capture.peak < SILENCE_PEAK_THRESHOLD &&
      !capture.restarting
    ) {
      capture.restarting = true;
      void switchToProcessedCapture(capture, operationId);
      return;
    }

    appendReplayChunk(pcm);
    const client = workerClientRef.current;
    if (client && !switchingRef.current) {
      client.sendAudio(pcm.buffer as ArrayBuffer);
    }
    scheduleDetection();
  }

  async function buildCapture(
    stream: MediaStream,
    raw: boolean,
    operationId: number,
  ): Promise<VoiceCapture> {
    const context = new AudioContext();
    let source: MediaStreamAudioSourceNode | null = null;
    let node: AudioWorkletNode | null = null;
    let analyserNode: AnalyserNode | null = null;
    let silentGain: GainNode | null = null;

    try {
      await context.audioWorklet.addModule(TINYASR_WORKLET_URL);
      source = context.createMediaStreamSource(stream);
      node = new AudioWorkletNode(context, "tinyasr-resampler");
      analyserNode = context.createAnalyser();
      analyserNode.fftSize = 512;
      analyserNode.smoothingTimeConstant = 0.75;
      silentGain = context.createGain();
      silentGain.gain.value = 0;

      captureIdRef.current += 1;
      const capture: VoiceCapture = {
        id: captureIdRef.current,
        stream,
        context,
        source,
        node,
        analyser: analyserNode,
        silentGain,
        raw,
        heardSamples: 0,
        peak: 0,
        restarting: false,
      };
      node.port.onmessage = (event: MessageEvent<Float32Array>) => {
        handleCaptureChunk(capture, event.data, operationId);
      };
      source.connect(node);
      source.connect(analyserNode);
      analyserNode.connect(silentGain);
      silentGain.connect(context.destination);
      if (context.state === "suspended") {
        await context.resume();
      }
      return capture;
    } catch (error) {
      try {
        node?.disconnect();
      } catch {
        // Ignore partially initialized audio nodes.
      }
      try {
        analyserNode?.disconnect();
      } catch {
        // Ignore partially initialized audio nodes.
      }
      try {
        silentGain?.disconnect();
      } catch {
        // Ignore partially initialized audio nodes.
      }
      try {
        source?.disconnect();
      } catch {
        // Ignore partially initialized audio nodes.
      }
      try {
        await context.close();
      } catch {
        // Ignore close errors on failed initialization.
      }
      throw error;
    }
  }

  async function switchToProcessedCapture(
    previous: VoiceCapture,
    operationId: number,
  ) {
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia(
        PROCESSED_AUDIO_CONSTRAINTS,
      );
      if (
        operationId !== operationIdRef.current ||
        captureRef.current !== previous
      ) {
        stopMediaStream(stream);
        return;
      }

      const next = await buildCapture(stream, false, operationId);
      if (
        operationId !== operationIdRef.current ||
        captureRef.current !== previous
      ) {
        disposeCapture(next);
        return;
      }

      activeStreamRef.current = stream;
      stream = null;
      captureRef.current = next;
      setAnalyser(next.analyser);
      disposeCapture(previous);
    } catch {
      stopMediaStream(stream);
      previous.restarting = false;
    }
  }

  async function start(): Promise<void> {
    const currentStatus = statusRef.current;
    if (
      currentStatus === "loading-runtime" ||
      currentStatus === "downloading-model" ||
      currentStatus === "listening" ||
      currentStatus === "finalizing"
    ) {
      return;
    }

    onBeforeStartRef.current?.();

    operationIdRef.current += 1;
    const operationId = operationIdRef.current;
    const abortController = new AbortController();
    abortControllerRef.current = abortController;
    const signal = abortController.signal;

    resetTranscript();
    clearReplayBuffer();
    resetDetectionState();
    setError(null);
    setProgress(null);
    setProgressLabel(null);
    setActiveLanguage(null);
    setAnalyser(null);
    activeLanguageRef.current = null;
    sessionActiveRef.current = false;
    detectionTokenRef.current += 1;
    switchTokenRef.current += 1;
    switchingRef.current = false;

    if (!isVoiceDictationSupported()) {
      setDetectionStatus("idle");
      updateStatus("error");
      setError({
        kind: "unsupported",
        message:
          "Voice dictation needs a secure browser with microphone, AudioWorklet, WebAssembly and Worker support.",
      });
      return;
    }

    updateStatus("loading-runtime");
    const selection = languageRef.current;

    let phase:
      | "microphone"
      | "runtime"
      | "manifest"
      | "helper"
      | "model-download"
      | "model-load"
      | "session"
      | "capture" = "microphone";
    let stream: MediaStream | null = null;

    try {
      stream = await navigator.mediaDevices.getUserMedia(
        RAW_AUDIO_CONSTRAINTS,
      );
      activeStreamRef.current = stream;
      if (operationId !== operationIdRef.current) {
        stopMediaStream(stream);
        return;
      }

      phase = "runtime";
      const client = getWorkerClient();
      if (!workerReadyRef.current) {
        const wasm = await loadTinyAsrWasm({ signal });
        if (operationId !== operationIdRef.current) return;
        const runtimeVersion = await client.initRuntime(wasm);
        if (operationId !== operationIdRef.current) return;
        workerReadyRef.current = true;
        runtimeVersionRef.current = runtimeVersion;
      }

      const runtimeVersion = runtimeVersionRef.current;
      phase = "manifest";
      let manifest = manifestRef.current;
      if (!manifest) {
        manifest = await fetchTinyAsrManifest({ signal });
        if (operationId !== operationIdRef.current) return;
        manifestRef.current = manifest;
      }

      let targetLanguage: VoiceLanguage;
      if (selection === "auto") {
        if (!tinylidLoadedRef.current) {
          phase = "helper";
          updateStatus("downloading-model");
          const tinylidModel = resolveTinyLid(manifest, runtimeVersion);
          const vadModel = resolveSileroVad(manifest, runtimeVersion);
          let vadGz: ArrayBuffer | undefined;

          setProgressLabel("Downloading language detection helper");
          setProgress({ loaded: 0, total: null });
          const tinylidGz = await fetchTinyAsrAsset(
            tinylidModel.url,
            tinylidModel.version,
            runtimeVersion,
            {
              signal,
              onProgress: (nextProgress) => {
                if (operationId === operationIdRef.current) {
                  setProgress(nextProgress);
                }
              },
            },
          );
          if (operationId !== operationIdRef.current) return;

          if (!vadLoadedRef.current) {
            setProgressLabel("Downloading speech detector");
            setProgress({ loaded: 0, total: null });
            vadGz = await fetchTinyAsrAsset(
              vadModel.url,
              vadModel.version,
              runtimeVersion,
              {
                signal,
                onProgress: (nextProgress) => {
                  if (operationId === operationIdRef.current) {
                    setProgress(nextProgress);
                  }
                },
              },
            );
            if (operationId !== operationIdRef.current) return;
          }

          phase = "model-load";
          setProgressLabel("Initializing language detection");
          await client.loadTinylid(tinylidGz, vadGz);
          if (operationId !== operationIdRef.current) return;
          tinylidLoadedRef.current = true;
          vadLoadedRef.current = true;
        }
        targetLanguage = resolveFallbackLanguage();
        setDetectionStatus("detecting");
      } else {
        targetLanguage = selection;
        setDetectionStatus("manual");
      }

      if (
        !loadedModelRef.current ||
        loadedModelRef.current.language !== targetLanguage
      ) {
        updateStatus("downloading-model");
        let vadGz: ArrayBuffer | undefined;
        if (!vadLoadedRef.current) {
          phase = "model-download";
          const vadModel = resolveSileroVad(manifest, runtimeVersion);
          setProgressLabel("Downloading speech detector");
          setProgress({ loaded: 0, total: null });
          vadGz = await fetchTinyAsrAsset(
            vadModel.url,
            vadModel.version,
            runtimeVersion,
            {
              signal,
              onProgress: (nextProgress) => {
                if (operationId === operationIdRef.current) {
                  setProgress(nextProgress);
                }
              },
            },
          );
          if (operationId !== operationIdRef.current) return;
        }

        phase = "model-download";
        const speechModel = resolveLanguageModel(
          manifest,
          targetLanguage,
          runtimeVersion,
        );
        setProgressLabel(`Downloading ${languageLabel(targetLanguage)} model`);
        setProgress({ loaded: 0, total: null });
        const modelGz = await fetchTinyAsrAsset(
          speechModel.url,
          speechModel.version,
          runtimeVersion,
          {
            signal,
            onProgress: (nextProgress) => {
              if (operationId === operationIdRef.current) {
                setProgress(nextProgress);
              }
            },
          },
        );
        if (operationId !== operationIdRef.current) return;

        phase = "model-load";
        setProgressLabel(`Loading ${languageLabel(targetLanguage)} model`);
        await client.loadModel(
          targetLanguage,
          speechModel.fileName,
          modelGz,
          vadGz,
        );
        if (operationId !== operationIdRef.current) return;
        vadLoadedRef.current = true;
        loadedModelRef.current = {
          language: targetLanguage,
          fileName: speechModel.fileName,
        };
      }

      phase = "session";
      await client.startSession(targetLanguage);
      if (operationId !== operationIdRef.current) return;
      sessionActiveRef.current = true;
      activeLanguageRef.current = targetLanguage;
      setActiveLanguage(targetLanguage);

      phase = "capture";
      const capture = await buildCapture(stream, true, operationId);
      if (operationId !== operationIdRef.current) {
        disposeCapture(capture);
        return;
      }
      captureRef.current = capture;
      activeStreamRef.current = stream;
      setAnalyser(capture.analyser);

      setProgress(null);
      setProgressLabel(null);
      if (selection === "auto") {
        setDetectionStatus("detecting");
      } else {
        setDetectionStatus("manual");
      }
      updateStatus("listening");
    } catch (caught) {
      if (operationId !== operationIdRef.current) {
        stopMediaStream(stream);
        return;
      }
      stopCapture();
      resetTranscript();
      clearReplayBuffer();
      activeLanguageRef.current = null;
      setActiveLanguage(null);
      setDetectionStatus("idle");
      if (phase !== "microphone") {
        resetWorker();
      }
      setProgress(null);
      setProgressLabel(null);

      if (phase === "microphone") {
        setError(microphoneError(caught));
      } else if (phase === "runtime") {
        setError({
          kind: "runtime",
          message:
            caught instanceof Error
              ? caught.message
              : "Could not load the TinyASR runtime.",
        });
      } else if (
        phase === "manifest" ||
        phase === "helper" ||
        phase === "model-download" ||
        phase === "model-load"
      ) {
        setError({
          kind: "model-download",
          message:
            caught instanceof Error
              ? caught.message
              : "Could not download the TinyASR language model.",
        });
      } else if (phase === "capture") {
        setError({
          kind: "microphone",
          message:
            "Could not start microphone processing. Check your browser's audio support and try again.",
        });
      } else {
        setError({
          kind: "recognition",
          message:
            caught instanceof Error
              ? caught.message
              : "Could not start voice dictation.",
        });
      }
      updateStatus("error");
    }
  }

  async function finalizeAutoDetection(
    client: TinyAsrWorkerClient,
    operationId: number,
  ): Promise<void> {
    if (languageRef.current !== "auto" || autoLanguageConfirmedRef.current) {
      return;
    }
    if (replaySamplesRef.current === 0) return;
    const pcm = concatReplayPcm();
    if (pcm.length === 0) return;

    try {
      const result = await client.detectLanguage(pcm.buffer as ArrayBuffer);
      if (operationId !== operationIdRef.current) return;
      if (!result.detected || !result.language) return;
      if (result.probability < TINYASR_FINAL_DETECTION_MIN_PROBABILITY) {
        return;
      }
      autoLanguageConfirmedRef.current = true;
      setDetectedLanguage(result.language);
      setDetectionStatus("detected");
      rememberDetectedLanguage(result.language);
      if (
        result.language !== activeLanguageRef.current ||
        !sessionActiveRef.current
      ) {
        await enqueueModelSwitch(result.language, operationId);
      }
    } catch {
      // Detection failure retains the fallback/current language.
    }
  }

  async function stop(): Promise<void> {
    if (statusRef.current !== "listening") return;

    const operationId = operationIdRef.current;
    updateStatus("finalizing");
    detectionTokenRef.current += 1;
    detectionInFlightRef.current = false;
    stopCapture();
    const isStillFinalizing = () => statusRef.current === "finalizing";

    const client = workerClientRef.current;
    if (!client) {
      resetTranscript();
      clearReplayBuffer();
      activeLanguageRef.current = null;
      setActiveLanguage(null);
      setDetectionStatus("idle");
      setError({
        kind: "recognition",
        message: "TinyASR worker is not available.",
      });
      updateStatus("error");
      return;
    }

    try {
      await switchQueueRef.current.catch(() => undefined);
      if (
        operationId !== operationIdRef.current ||
        !isStillFinalizing()
      ) {
        return;
      }

      if (
        languageRef.current === "auto" &&
        !autoLanguageConfirmedRef.current
      ) {
        await finalizeAutoDetection(client, operationId);
        await switchQueueRef.current.catch(() => undefined);
        if (
          operationId !== operationIdRef.current ||
          !isStillFinalizing()
        ) {
          return;
        }
      }

      const finalEvents = await client.stopSession();
      if (operationId !== operationIdRef.current) return;
      sessionActiveRef.current = false;
      const next = applyTinyAsrEvents(transcriptRef.current, finalEvents);
      transcriptRef.current = next;
      const finalText = getTranscriptText(next).trim();
      resetTranscript();
      clearReplayBuffer();
      setProgress(null);
      setProgressLabel(null);
      activeLanguageRef.current = null;
      setActiveLanguage(null);
      setDetectionStatus("idle");

      if (!finalText) {
        updateStatus("error");
        setError({
          kind: "recognition",
          message: "No speech was recognized. Try again.",
        });
        return;
      }

      updateStatus("idle");
      onFinalTranscriptRef.current(finalText);
    } catch (caught) {
      if (operationId !== operationIdRef.current) return;
      resetTranscript();
      clearReplayBuffer();
      resetWorker();
      setProgress(null);
      setProgressLabel(null);
      activeLanguageRef.current = null;
      setActiveLanguage(null);
      setDetectionStatus("idle");
      setError({
        kind: "recognition",
        message:
          caught instanceof Error
            ? caught.message
            : "Could not finish TinyASR recognition.",
      });
      updateStatus("error");
    }
  }

  async function cancel(): Promise<void> {
    const previousStatus = statusRef.current;
    const wasSwitching = switchingRef.current;
    operationIdRef.current += 1;
    detectionTokenRef.current += 1;
    detectionInFlightRef.current = false;
    switchTokenRef.current += 1;
    switchingRef.current = false;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    stopCapture();
    resetTranscript();
    clearReplayBuffer();
    setProgress(null);
    setProgressLabel(null);
    setError(null);
    activeLanguageRef.current = null;
    sessionActiveRef.current = false;
    setActiveLanguage(null);
    setDetectionStatus("idle");
    setDetectedLanguage(null);
    updateStatus("idle");

    const client = workerClientRef.current;
    if (!client) return;

    if (
      previousStatus === "loading-runtime" ||
      previousStatus === "downloading-model" ||
      wasSwitching
    ) {
      resetWorker();
      return;
    }

    if (
      previousStatus === "listening" ||
      previousStatus === "finalizing"
    ) {
      void client.cancelSession().catch(() => {
        if (workerClientRef.current === client) resetWorker();
      });
    }
  }

  function setLanguage(nextLanguage: VoiceLanguageSelection) {
    if (nextLanguage === languageRef.current) return;
    const currentStatus = statusRef.current;
    if (
      currentStatus === "loading-runtime" ||
      currentStatus === "downloading-model" ||
      currentStatus === "finalizing"
    ) {
      return;
    }

    if (currentStatus === "listening") {
      if (nextLanguage === "auto") return;
      languageRef.current = nextLanguage;
      setLanguageState(nextLanguage);
      rememberManualLanguage(nextLanguage);
      detectionTokenRef.current += 1;
      detectionInFlightRef.current = false;
      setDetectedLanguage(null);
      setDetectionStatus("manual");
      setProgress(null);
      setProgressLabel(null);
      const operationId = operationIdRef.current;
      if (
        activeLanguageRef.current !== nextLanguage ||
        switchingRef.current
      ) {
        void enqueueModelSwitch(nextLanguage, operationId);
      }
      return;
    }

    languageRef.current = nextLanguage;
    setLanguageState(nextLanguage);
    if (nextLanguage === "en" || nextLanguage === "hi") {
      rememberManualLanguage(nextLanguage);
    }
    setDetectedLanguage(null);
    setDetectionStatus(nextLanguage === "auto" ? "idle" : "manual");
    if (currentStatus === "error") {
      setError(null);
      updateStatus("idle");
    }
  }

  function dismissError() {
    if (statusRef.current !== "error") return;
    setError(null);
    updateStatus("idle");
  }

  const isBusy =
    status === "loading-runtime" ||
    status === "downloading-model" ||
    status === "listening" ||
    status === "finalizing";

  return {
    status,
    language,
    setLanguage,
    activeLanguage,
    detectionStatus,
    detectedLanguage,
    analyser,
    partialText,
    progress,
    progressLabel,
    error,
    isBusy,
    start,
    stop,
    cancel,
    retry: start,
    dismissError,
  };
}
