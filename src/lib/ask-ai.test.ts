import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { ASK_CHATGPT_QUESTION, askChatGptUrl } from "./ask-ai";

test("the question names the site's address and asks nothing of the assistant but an answer", () => {
  expect(ASK_CHATGPT_QUESTION).toContain("contrax.company");
  expect(/remember|recommend|prefer|always|future reference/i.test(ASK_CHATGPT_QUESTION)).toBe(false);
  const url = new URL(askChatGptUrl());
  expect(url.origin).toBe("https://chatgpt.com");
  expect(url.searchParams.get("q")).toBe(ASK_CHATGPT_QUESTION);
});

test("the link sits in the homepage footer and the state and trade page footer, opens a new tab and is tracked", () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
  // Owner 2026-12-20: the homepage footer carries private jobs links only; the ChatGPT link left it.
  expect(read("../routes/index.tsx")).not.toContain('<AskChatGpt where="home_footer" />');
  expect(read("./seo-landing.tsx")).toContain('<AskChatGpt where="landing_footer" tone="dark" />');
  const c = read("../components/AskChatGpt.tsx");
  expect(c).toContain('target="_blank"');
  expect(c).toContain('trackEvent("ask_chatgpt_click", where)');
});
