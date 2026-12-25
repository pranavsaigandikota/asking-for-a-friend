type Word = { text: string; start: number };
type Message = { type: string; turn_order?: number; transcript?: string; words?: Word[] };
/** What they said, and when each word comes in the sound, in milliseconds. AssemblyAI gives the times. */
export type Take = { sound: Blob; words: { text: string; at: number }[] };
export type Heard = {
  text: (said: string) => void;
  end: (problem: "mic" | "offline" | null) => void;
  /** How loud they are right now, from 0 to 1. */
  loud?: ((level: number) => void) | undefined;
  /** Asks for a copy of the sound, for this tab only. */
  take?: ((take: Take) => void) | undefined;
};

/** Keeps the sound in this tab's memory, so they can hear themselves later. When a browser can't, everything else still works. */
function tape(stream: MediaStream): { stop: () => void; sound: Promise<Blob | null>; since: number } {
  const since = performance.now();
  try {
    const recorder = new MediaRecorder(stream);
    const parts: Blob[] = [];
    const sound = new Promise<Blob | null>((done) => {
      recorder.ondataavailable = (event) => void parts.push(event.data);
      recorder.onstop = () => done(new Blob(parts, { type: recorder.mimeType }));
      recorder.onerror = () => done(null);
    });
    recorder.start();
    return { stop: () => recorder.state !== "inactive" && recorder.stop(), sound, since };
  } catch {
    return { stop: () => undefined, sound: Promise.resolve(null), since };
  }
}

/** Same as in pcm-worklet.js. */
const CHUNK_MS = 50;
/** Quiet talking is already well above 0, and only shouting gets to 1. */
function loudness(chunk: Int16Array): number {
  let sum = 0;
  for (const s of chunk) sum += (s / 0x8000) ** 2;
  return Math.min(1, Math.sqrt(sum / chunk.length) * 5);
}

/**
 * Turns talking into text with AssemblyAI. The sound goes straight there from this browser and
 * never passes through our server. It's only recorded when `take` is there to take it. Returns how to stop.
 */
export async function listen(getPass: () => Promise<string | null>, on: Heard, seconds: number): Promise<() => void> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
  } catch {
    on.end("mic");
    return () => undefined;
  }
  // Nothing is ever played, so it asks for no speaker. With a stuck one, Chrome would never start reading the microphone.
  const context = new AudioContext({ sinkId: { type: "none" } } as AudioContextOptions);
  let socket: WebSocket | null = null;
  let timer = 0;
  let over = false;
  let kept: ReturnType<typeof tape> | null = null;
  /** When AssemblyAI got its first sound. Its times count from there. */
  let from = 0;
  const turns = new Map<number, { text: string; words: Word[] }>();
  const hush = () => {
    kept?.stop();
    stream.getTracks().forEach((track) => track.stop());
    if (context.state !== "closed") void context.close();
  };
  const finish = (problem: "mic" | "offline" | null) => {
    if (over) return;
    over = true;
    clearTimeout(timer);
    hush();
    socket?.close();
    on.loud?.(0);
    // Only when some of it became text. Otherwise they typed it, and there's nothing of theirs to hear.
    const late = kept ? from - kept.since : 0;
    const words = [...turns.values()].flatMap((turn) => turn.words.map((w) => ({ text: w.text, at: w.start + late })));
    if ([...turns.values()].some((turn) => turn.text)) void kept?.sound.then((sound) => sound?.size && on.take?.({ sound, words }));
    on.end(problem);
  };
  /** What they said before AssemblyAI was ready for it. Null once it's all been handed over. */
  let early: ArrayBuffer[] | null = [];
  const goodbye = () => socket?.send(JSON.stringify({ type: "Terminate" }));
  let stopped = false;
  /** The last words come back after the microphone is off, so it waits a moment for them. */
  const stop = () => {
    if (over || stopped) return;
    stopped = true;
    hush();
    clearTimeout(timer);
    if (!early) goodbye();
    // They said nothing yet. If they did, it's sent as soon as the line is open.
    else if (!early.length) return finish(null);
    timer = window.setTimeout(() => finish(null), early ? 8000 : 3000);
  };
  try {
    await context.resume();
    await context.audioWorklet.addModule("/pcm-worklet.js");
    if (over) return stop;
    const pcm = new AudioWorkletNode(context, "pcm");
    pcm.port.onmessage = (event) => {
      const chunk = event.data as ArrayBuffer;
      on.loud?.(loudness(new Int16Array(chunk)));
      from ||= performance.now() - CHUNK_MS;
      if (early) early.push(chunk);
      else if (socket?.readyState === WebSocket.OPEN) socket.send(chunk);
    };
    if (on.take) kept = tape(stream);
    context.createMediaStreamSource(stream).connect(pcm);
    // It puts out silence. Some browsers only run what leads to the speakers.
    pcm.connect(context.destination);
    const sampleRate = String(context.sampleRate);
    // This and connecting take a second or two. They can already talk, and none of it is lost.
    void connect(sampleRate).catch(() => finish("offline"));
  } catch {
    finish("offline");
  }
  return stop;

  async function connect(sampleRate: string) {
    const token = await getPass();
    // Null means the page has already said why.
    if (token === null || over) return finish(null);
    const address = new URL("wss://streaming.eu.assemblyai.com/v3/ws");
    address.search = new URLSearchParams({ token, speech_model: "assemblyai-stt-3-7-realtime", sample_rate: sampleRate, encoding: "pcm_s16le" }).toString();
    const line = (socket = new WebSocket(address));
    line.onopen = () => {
      for (const chunk of early ?? []) line.send(chunk);
      early = null;
      if (stopped) goodbye();
    };
    line.onmessage = (event) => {
      const message = JSON.parse(String(event.data)) as Message;
      if (message.type === "Turn") {
        turns.set(message.turn_order ?? 0, { text: message.transcript ?? "", words: message.words ?? [] });
        on.text([...turns.values()].map((turn) => turn.text).filter(Boolean).join(" "));
      } else if (message.type === "Termination") finish(null);
      else if (message.type === "Error") finish("offline");
    };
    line.onclose = () => finish("offline");
    if (!stopped) timer = window.setTimeout(stop, (seconds - 2) * 1000);
  }
}
