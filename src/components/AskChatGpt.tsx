import { ASK_CHATGPT_LABEL, ASK_CHATGPT_NOTE, askChatGptUrl } from "~/lib/ask-ai";
import { trackEvent } from "~/lib/track";

/** A small footer line that opens ChatGPT with a question about Contrax (see ~/lib/ask-ai). */
export function AskChatGpt({ where, tone = "light" }: { where: string; tone?: "light" | "dark" }) {
  const text = tone === "dark" ? "text-gray-400" : "text-[#56647a] dark:text-[#9fb0c8]";
  const link = tone === "dark" ? "text-amber-400 hover:text-amber-300" : "text-blue-700 hover:text-blue-600 dark:text-blue-300";
  return (
    <p className={`text-sm ${text}`}>
      {ASK_CHATGPT_NOTE}{" "}
      <a
        href={askChatGptUrl()}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => trackEvent("ask_chatgpt_click", where)}
        className={`font-semibold underline underline-offset-4 ${link}`}
      >
        {ASK_CHATGPT_LABEL} →
      </a>
    </p>
  );
}
