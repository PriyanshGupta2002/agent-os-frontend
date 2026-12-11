export interface SseFrame {
  data: string;
  event?: string;
  id?: string;
  retry?: number;
}

export async function* readSseFrames(
  stream: ReadableStream<Uint8Array>,
): AsyncGenerator<SseFrame> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let data: string[] = [];
  let event: string | undefined;
  let lastEventId: string | undefined;
  let retry: number | undefined;

  const processLine = (line: string): SseFrame | undefined => {
    if (line === "") {
      if (data.length === 0) {
        event = undefined;
        retry = undefined;
        return undefined;
      }

      const frame: SseFrame = {
        data: data.join("\n"),
        event,
        id: lastEventId,
        retry,
      };
      data = [];
      event = undefined;
      retry = undefined;
      return frame;
    }

    if (line.startsWith(":")) return undefined;

    const separator = line.indexOf(":");
    const field = separator === -1 ? line : line.slice(0, separator);
    let value = separator === -1 ? "" : line.slice(separator + 1);
    if (value.startsWith(" ")) value = value.slice(1);

    if (field === "data") data.push(value);
    else if (field === "event") event = value;
    else if (field === "id" && !value.includes("\0")) lastEventId = value;
    else if (field === "retry" && /^\d+$/.test(value)) {
      retry = Number(value);
    }

    return undefined;
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      while (true) {
        const lineEnding = buffer.search(/[\r\n]/);
        if (lineEnding === -1) break;
        if (buffer[lineEnding] === "\r" && lineEnding === buffer.length - 1) {
          break;
        }

        const endingLength =
          buffer[lineEnding] === "\r" && buffer[lineEnding + 1] === "\n"
            ? 2
            : 1;
        const line = buffer.slice(0, lineEnding);
        buffer = buffer.slice(lineEnding + endingLength);

        const frame = processLine(line);
        if (frame) yield frame;
      }
    }

    buffer += decoder.decode();
    if (buffer.endsWith("\r")) {
      const frame = processLine(buffer.slice(0, -1));
      if (frame) yield frame;
      buffer = "";
    } else if (buffer) {
      const frame = processLine(buffer);
      if (frame) yield frame;
    }

    const finalFrame = processLine("");
    if (finalFrame) yield finalFrame;
  } finally {
    reader.releaseLock();
  }
}
