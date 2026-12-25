type Message = { type: string; turn_order?: number; transcript?: string };
export type Heard = { text: (said: string) => void; end: (problem: "mic" | "offline" | null) => void; /** Asks for a copy of the sound, for this tab only. */ sound?: ((sound: Blob) => void) | undefined };

/** Keeps the sound in this tab's memory, so they can hear themselves later. When a browser can't, everything else still works. */
function tape(stream: MediaStream): { stop: () => void; sound: Promise<Blob | null> } {
  try {
    const recorder = new MediaRecorder(stream);
    const parts: Blob[] = [];
    const sound = new Promise<Blob | null>((done) => {
      recorder.ondataavailable = (event) => void parts.push(event.data);
      recorder.onstop = () => done(new Blob(parts, { type: recorder.mimeType }));
      recorder.onerror = () => done(null);
    });
    recorder.start();
    return { stop: () => recorder.state !== "inactive" && recorder.stop(), sound };
  } catch {
    return { stop: () => undefined, sound: Promise.resolve(null) };
  }
}

/**
 * Turns talking into text with AssemblyAI. The sound goes straight there from this browser and
 * never passes through our server. It's only recorded when `sound` is there to take it. Returns how to stop.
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
  const turns = new Map<number, string>();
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
    // Only when some of it became text. Otherwise they typed it, and there's nothing of theirs to hear.
    if ([...turns.values()].some(Boolean)) void kept?.sound.then((sound) => sound?.size && on.sound?.(sound));
    on.end(problem);
  };
  /** The last words come back after the microphone is off, so it waits a moment for them. */
  const stop = () => {
    if (over) return;
    hush();
    clearTimeout(timer);
    if (socket?.readyState !== WebSocket.OPEN) return finish(null);
    socket.send(JSON.stringify({ type: "Terminate" }));
    timer = window.setTimeout(() => finish(null), 3000);
  };
  try {
    await context.resume();
    await context.audioWorklet.addModule("/pcm-worklet.js");
    const token = await getPass();
    // Null means the page has already said why.
    if (token === null || over) {
      finish(null);
      return stop;
    }
    const address = new URL("wss://streaming.eu.assemblyai.com/v3/ws");
    address.search = new URLSearchParams({ token, speech_model: "assemblyai-stt-3-7-realtime", sample_rate: String(context.sampleRate), encoding: "pcm_s16le" }).toString();
    socket = new WebSocket(address);
    const open = socket;
    const pcm = new AudioWorkletNode(context, "pcm");
    context.createMediaStreamSource(stream).connect(pcm);
    // It puts out silence. Some browsers only run what leads to the speakers.
    pcm.connect(context.destination);
    pcm.port.onmessage = (event) => open.readyState === WebSocket.OPEN && open.send(event.data as ArrayBuffer);
    if (on.sound) kept = tape(stream);
    open.onmessage = (event) => {
      const message = JSON.parse(String(event.data)) as Message;
      if (message.type === "Turn") {
        turns.set(message.turn_order ?? 0, message.transcript ?? "");
        on.text([...turns.values()].filter(Boolean).join(" "));
      } else if (message.type === "Termination") finish(null);
      else if (message.type === "Error") finish("offline");
    };
    open.onclose = () => finish("offline");
    timer = window.setTimeout(stop, (seconds - 2) * 1000);
  } catch {
    finish("offline");
  }
  return stop;
}
