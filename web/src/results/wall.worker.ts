/** Builds chips for the wall in the background, one after the other. */
import { buildSmall, type WallNews, type WallOrder } from "./small.ts";

// The types of the page and of a worker exclude each other, so the two parts used here are named.
const worker = self as unknown as {
  onmessage: (event: MessageEvent<WallOrder>) => void;
  postMessage: (news: WallNews, transfer?: Transferable[]) => void;
};

worker.onmessage = ({ data }) => {
  buildSmall(data, {
    clock: () => performance.now(),
    tell: (news, transfer = []) => {
      worker.postMessage(news, transfer);
    },
  });
};
