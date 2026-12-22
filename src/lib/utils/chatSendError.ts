// What a chat input shows when a send fails: the server's refusal
// if any, otherwise a plain sentence (never a 404/5xx/proxy body)
interface ChatSendFailure {
  offline?: boolean;
  status?: number;
  message: string;
}

export const chatSendError = (err: ChatSendFailure): string => {
  if (err.offline) return 'You are offline';
  if ([400, 403, 429].includes(err.status!)) return err.message;
  return "Couldn't send your message";
};
