import { clickDownloadLink, SAVE_CHANNEL } from '../shared/download';

/** The worker has no document, so it hands its files here to be saved. */
const channel = new BroadcastChannel(SAVE_CHANNEL);
channel.onmessage = (event: MessageEvent<{ blob: Blob; filename: string }>) => {
  channel.postMessage({ url: clickDownloadLink(event.data.blob, event.data.filename) });
};
