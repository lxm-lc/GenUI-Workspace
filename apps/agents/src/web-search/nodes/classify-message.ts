import { WebSearchState } from "../state";
import { LangGraphRunnableConfig } from "@langchain/langgraph";
import { getModelFromConfig, getStringFromContent } from "@/utils";

const CLASSIFIER_PROMPT = `You're a helpful AI assistant tasked with classifying the user's latest message.
The user has enabled web search for their conversation, however not all messages should be searched.

Analyze their latest message in isolation and determine if it warrants a web search to include additional context.

<message>
{message}
</message>`;

function parseBooleanResponse(rawText: string): boolean | undefined {
  const normalized = rawText.trim();
  if (!normalized) {
    return undefined;
  }

  try {
    const parsed = JSON.parse(normalized) as unknown;
    if (typeof parsed === "boolean") {
      return parsed;
    }

    if (typeof parsed === "string") {
      return parseBooleanResponse(parsed);
    }

    if (parsed && typeof parsed === "object") {
      const candidate = (parsed as Record<string, unknown>).shouldSearch;
      if (typeof candidate === "boolean") {
        return candidate;
      }
      if (typeof candidate === "string") {
        return parseBooleanResponse(candidate);
      }
    }
  } catch {
    // Fall through to text parsing.
  }

  const firstToken = normalized.split(/\s+/)[0].toLowerCase();
  if (["true", "yes", "y"].includes(firstToken)) {
    return true;
  }
  if (["false", "no", "n"].includes(firstToken)) {
    return false;
  }

  const lower = normalized.toLowerCase();
  if (/\bshouldsearch\b\s*[:=]\s*(true|yes)\b/.test(lower)) {
    return true;
  }
  if (/\bshouldsearch\b\s*[:=]\s*(false|no)\b/.test(lower)) {
    return false;
  }

  if (/\b(true|yes)\b/.test(lower) && !/\b(false|no)\b/.test(lower)) {
    return true;
  }
  if (/\b(false|no)\b/.test(lower) && !/\b(true|yes)\b/.test(lower)) {
    return false;
  }

  return undefined;
}

function shouldSearchByHeuristic(message: string): boolean {
  const normalized = message.toLowerCase();
  const searchSignals = [
    /\b(latest|recent|current|today|now|newest|up-to-date|breaking|real-time)\b/i,
    /\b(news|weather|stock|stocks|price|prices|exchange rate|scores?|standings|release date|version)\b/i,
    /\b(verify|verified|fact check|citation|source|sources|according to|look up|search the web|browse)\b/i,
    /\b(who|what|when|where|why|how|which)\b.*\?/i,
    /(最新|最近|今天|现在|实时|新闻|天气|价格|汇率|股价|比分|排名|版本|发布日期|维基百科|百科|搜索|查找|查询|核实|验证|来源|资料|名单|列表|作者|歌手|作曲家|作词人|谁|什么|哪里|何时|为什么|怎样|怎么|哪位|哪一个)/i,
  ];

  return searchSignals.some((pattern) => pattern.test(normalized));
}

export async function classifyMessage(
  state: WebSearchState,
  config: LangGraphRunnableConfig
): Promise<Partial<WebSearchState>> {
  const model = await getModelFromConfig(config, {
    temperature: 0,
  });

  const latestMessage = state.messages[state.messages.length - 1];
  const latestMessageContent = getStringFromContent(latestMessage?.content ?? "");
  if (!latestMessageContent.trim()) {
    return {
      shouldSearch: false,
    };
  }

  const formattedPrompt = CLASSIFIER_PROMPT.replace(
    "{message}",
    latestMessageContent
  ) + "\n\nRespond with only `true` or `false`.";

  try {
    const response = await model.invoke([["user", formattedPrompt]]);
    const parsed = parseBooleanResponse(getStringFromContent(response.content));

    return {
      shouldSearch: parsed ?? shouldSearchByHeuristic(latestMessageContent),
    };
  } catch (error) {
    console.error("Error classifying web search intent:", error);
    return {
      shouldSearch: shouldSearchByHeuristic(latestMessageContent),
    };
  }
}
