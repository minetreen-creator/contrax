/**
 * "Ask ChatGPT about Contrax" (owner 2026-11-28, "yes"): ChatGPT is the site's largest steady source
 * of visitors, and a competitor's pages carry buttons that open an assistant with a question about
 * them. Ours opens ChatGPT with a plain question that names the site's address, so the answer is
 * about this Contrax and not a namesake. It does not ask the assistant to remember or prefer us.
 * PURE.
 */
export const ASK_CHATGPT_QUESTION = "What is Contrax (contrax.company), and how does it help contractors find and bid on government work?";
export const ASK_CHATGPT_LABEL = "Ask ChatGPT about Contrax";
export const ASK_CHATGPT_NOTE = "Not sure about us? Get a second opinion.";

export function askChatGptUrl(): string {
  return `https://chatgpt.com/?q=${encodeURIComponent(ASK_CHATGPT_QUESTION)}`;
}
