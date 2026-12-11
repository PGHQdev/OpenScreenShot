/** Defense in depth: extension messages should not be trusted on shape alone. */

export function isExtensionSender(sender: chrome.runtime.MessageSender | undefined): boolean {
  return !!sender?.id && sender.id === chrome.runtime.id;
}

export function isExtensionPage(sender: chrome.runtime.MessageSender | undefined): boolean {
  if (!isExtensionSender(sender) || !sender?.url) return false;
  return sender.url.startsWith(chrome.runtime.getURL(''));
}

export function isOffscreenDocument(sender: chrome.runtime.MessageSender | undefined): boolean {
  if (!isExtensionSender(sender) || !sender?.url) return false;
  return sender.url === chrome.runtime.getURL('src/offscreen/index.html');
}
