/** Runs the engine in the background, so that the page never freezes while a chip is built. */
import { type BuildNews, type BuildOrder, runBuild } from "./run-build.ts";

// The types of the page and of a worker exclude each other, so the two parts used here are named.
const worker = self as unknown as {
  onmessage: (event: MessageEvent<BuildOrder>) => void;
  postMessage: (news: BuildNews, transfer?: Transferable[]) => void;
};

worker.onmessage = ({ data }) => {
  runBuild(data, {
    clock: () => performance.now(),
    tell: (news, transfer = []) => {
      worker.postMessage(news, transfer);
    },
  });
};
