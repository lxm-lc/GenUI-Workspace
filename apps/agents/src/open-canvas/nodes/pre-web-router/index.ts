import { BaseMessage } from "@langchain/core/messages";
import { LangGraphRunnableConfig } from "@langchain/langgraph";
import { v4 as uuidv4 } from "uuid";
import { z } from "zod";
import {
  PendingWebGenerationRequest,
  WebGenerationRouterDecision,
} from "@opencanvas/shared/types";
import { getModelFromConfig, getStringFromContent } from "@/utils";
import {
  SimpleLLMLogger,
  extractOutputContent,
  extractRequestInfo,
  extractSystemPrompt,
  extractUserPrompt,
} from "../../utils/llm-logger";
import {
  OpenCanvasGraphAnnotation,
  OpenCanvasGraphReturnType,
} from "../../state";
import { WEB_GENERATION_ROUTER_PROMPT } from "./prompts";

export const WEB_GENERATION_ROUTER_THRESHOLD = 0.7;

const routerOutputSchema = z.object({
  explicit_web_request: z.union([z.literal(-1), z.literal(0), z.literal(1)]),
  web_generation_score: z.coerce.number().min(0).max(1),
  reason: z.string().min(1),
  suggested_web_content: z.string(),
});

type RouterOutput = z.infer<typeof routerOutputSchema>;

function extractJsonCandidate(rawText: string): string {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return "";
  }

  const firstBrace = trimmed.indexOf("{");
  const firstBracket = trimmed.indexOf("[");
  let start = -1;

  if (firstBrace === -1) {
    start = firstBracket;
  } else if (firstBracket === -1) {
    start = firstBrace;
  } else {
    start = Math.min(firstBrace, firstBracket);
  }

  if (start === -1) {
    return trimmed;
  }

  return trimmed.slice(start);
}

function safeJsonParse(rawText: string): unknown {
  const candidate = extractJsonCandidate(rawText).trim();
  if (!candidate) {
    return null;
  }

  try {
    return JSON.parse(candidate);
  } catch {
    return null;
  }
}

function normalizeRouterOutput(rawValue: unknown): RouterOutput | undefined {
  if (!rawValue || typeof rawValue !== "object" || Array.isArray(rawValue)) {
    return undefined;
  }

  const candidate = rawValue as Record<string, unknown>;
  const parsed = routerOutputSchema.safeParse(candidate);
  if (parsed.success) {
    return parsed.data;
  }

  return undefined;
}

export function fallbackRouterOutput(latestUserInput: string): RouterOutput {
  const text = latestUserInput.toLowerCase();
  const explicitWebHints = [
    "\u751f\u6210\u7f51\u9875",
    "\u521b\u5efa\u7f51\u9875",
    "\u505a\u4e00\u4e2a\u7f51\u9875",
    "\u505a\u4e2a\u7f51\u9875",
    "\u751f\u6210\u7f51\u7ad9",
    "\u521b\u5efa\u7f51\u7ad9",
    "\u505a\u4e00\u4e2a\u7f51\u7ad9",
    "\u505a\u4e2a\u7f51\u7ad9",
    "dashboard",
    "landing page",
    "web app",
    "website",
    "\u7f51\u9875",
    "\u7f51\u7ad9",
    "\u4eea\u8868\u76d8",
    "\u4f5c\u54c1\u96c6",
    "\u4e2a\u4eba\u4e3b\u9875",
  ];
  const explicitTextHints = [
    "\u53ea\u56de\u7b54\u6587\u5b57",
    "\u53ea\u8981\u6587\u5b57",
    "\u4e0d\u8981\u7f51\u9875",
    "\u4e0d\u9700\u8981\u7f51\u9875",
    "\u4e0d\u7528\u7f51\u9875",
    "\u4e0d\u8981\u751f\u6210\u7f51\u9875",
    "\u4e0d\u751f\u6210\u7f51\u9875",
    "\u4ec5\u6587\u5b57",
    "\u7eaf\u6587\u5b57",
  ];

  if (explicitTextHints.some((hint) => text.includes(hint))) {
    return {
      explicit_web_request: 0,
      web_generation_score: 0,
      reason: "The user explicitly requested text-only output.",
      suggested_web_content: latestUserInput,
    };
  }

  if (explicitWebHints.some((hint) => text.includes(hint))) {
    return {
      explicit_web_request: 1,
      web_generation_score: 0.95,
      reason: "The user explicitly requested a webpage or interactive web UI.",
      suggested_web_content: latestUserInput,
    };
  }

  const score = [
    "\u5c55\u793a",
    "\u603b\u7ed3",
    "\u6574\u7406",
    "\u4f5c\u54c1",
    "\u7ecf\u5386",
    "\u6d41\u7a0b",
    "\u65f6\u95f4\u7ebf",
    "\u56fe\u8868",
    "\u6570\u636e",
    "portfolio",
    "timeline",
    "profile",
    "dashboard",
    "\u7b80\u5386",
    "\u4f5c\u54c1\u96c6",
    "\u4e2a\u4eba\u4e3b\u9875",
  ].some((hint) => text.includes(hint))
    ? 0.78
    : 0.28;

  return {
    explicit_web_request: -1,
    web_generation_score: score,
    reason:
      score >= WEB_GENERATION_ROUTER_THRESHOLD
        ? "The request looks like it could benefit from a webpage."
        : "The request is better handled as a direct text response.",
    suggested_web_content: latestUserInput,
  };
}
function getLatestHumanMessage(
  state: typeof OpenCanvasGraphAnnotation.State
): BaseMessage | undefined {
  return state._messages.findLast((message) => message.getType() === "human");
}

function buildConversationSnippet(
  state: typeof OpenCanvasGraphAnnotation.State
): string {
  return state._messages
    .slice(-6)
    .map((message) => {
      const role = message.getType();
      const text = getStringFromContent(message.content);
      return `<${role}>\n${text}\n</${role}>`;
    })
    .join("\n\n");
}

export function computeDecision(
  result: RouterOutput
): WebGenerationRouterDecision {
  if (result.explicit_web_request === 1) {
    return "AUTO_GENERATE";
  }

  if (result.explicit_web_request === 0) {
    return "NO_GENERATE";
  }

  if (result.web_generation_score >= WEB_GENERATION_ROUTER_THRESHOLD) {
    return "ASK_USER";
  }

  return "NO_GENERATE";
}

function logRouterDecision(
  result: RouterOutput | PendingWebGenerationRequest,
  decision: WebGenerationRouterDecision
): void {
  const explicitWebRequest =
    "explicit_web_request" in result
      ? result.explicit_web_request
      : result.explicitWebRequest;
  const webGenerationScore =
    "web_generation_score" in result
      ? result.web_generation_score
      : result.webGenerationScore;
  const reason = result.reason;
  const suggestedWebContent =
    "suggested_web_content" in result
      ? result.suggested_web_content
      : result.suggestedWebContent;

  console.log(
    `======== Web Generation Router ========\n\nExplicit Web Request:\n${explicitWebRequest}\n\nScore:\n${webGenerationScore}\n\nThreshold:\nAUTO_GENERATE >= ${WEB_GENERATION_ROUTER_THRESHOLD}\nASK_USER >= ${WEB_GENERATION_ROUTER_THRESHOLD}\nNO_GENERATE < ${WEB_GENERATION_ROUTER_THRESHOLD}\n\nDecision:\n${decision}\n\nReason:\n${reason}\n\nSuggested Web:\n${suggestedWebContent}\n\n=======================================`
  );
}

function toPendingRequest(
  result: RouterOutput,
  latestUserInput: string,
  decision: WebGenerationRouterDecision,
  status: PendingWebGenerationRequest["status"]
): PendingWebGenerationRequest {
  return {
    requestId: uuidv4(),
    originalUserInput: latestUserInput,
    explicitWebRequest: result.explicit_web_request,
    webGenerationScore: result.web_generation_score,
    reason: result.reason,
    suggestedWebContent: result.suggested_web_content || latestUserInput,
    plannedWebGeneration: result.suggested_web_content || latestUserInput,
    routerDecision: decision,
    status,
    userConfirmed: status === "confirmed",
    userRejected: status === "rejected",
  };
}

export async function preWebRouter(
  state: typeof OpenCanvasGraphAnnotation.State,
  config: LangGraphRunnableConfig
): Promise<OpenCanvasGraphReturnType> {
  const requestInfo = extractRequestInfo(config);
  const latestHumanMessage = getLatestHumanMessage(state);
  if (!latestHumanMessage) {
    throw new Error("No recent human message found");
  }

  const latestUserInput = getStringFromContent(latestHumanMessage.content);
  const latestMessageKwargs =
    (latestHumanMessage.additional_kwargs as Record<string, any> | undefined) ||
    {};
  const requestedAction = latestMessageKwargs.webGenerationAction as
    | "confirm"
    | "reject"
    | undefined;
  const requestedActionId = latestMessageKwargs.webGenerationRequestId as
    | string
    | undefined;

  const currentPending = state.pendingWebGenerationRequest;
  const actionMatchesPending =
    Boolean(requestedAction) &&
    Boolean(requestedActionId) &&
    currentPending?.requestId === requestedActionId;

  if (requestedAction && actionMatchesPending && currentPending) {
    const normalizedDecision =
      requestedAction === "confirm" ? "AUTO_GENERATE" : "NO_GENERATE";
    const updatedPending = {
      ...currentPending,
      routerDecision: normalizedDecision,
      status: requestedAction === "confirm" ? "confirmed" : "rejected",
      userConfirmed: requestedAction === "confirm",
      userRejected: requestedAction === "reject",
    } satisfies PendingWebGenerationRequest;

    logRouterDecision(updatedPending, normalizedDecision);

    await SimpleLLMLogger.logLLMStep(
      "preWebRouterConfirmation",
      JSON.stringify(updatedPending, null, 2),
      latestUserInput,
      JSON.stringify(updatedPending, null, 2),
      requestInfo
    );

    return {
      pendingWebGenerationRequest: updatedPending,
      next: requestedAction === "confirm" ? "analyzeRequirements" : "replyToGeneralInput",
    };
  }

  const model = await getModelFromConfig(config, {
    temperature: 0,
  });

  const conversationSnippet = buildConversationSnippet(state);
  const userPrompt = [
    `Conversation:\n${conversationSnippet}`,
    `Latest user request:\n${latestUserInput}`,
    `Return strict JSON only.`,
  ].join("\n\n");

  const messages = [
    { role: "system", content: WEB_GENERATION_ROUTER_PROMPT },
    { role: "user", content: userPrompt },
  ];

  let rawResponse: unknown;
  let parsedResult: RouterOutput | undefined;
  try {
    rawResponse = await model.invoke(messages);
    const rawText = extractOutputContent(rawResponse);
    parsedResult =
      normalizeRouterOutput(
        (rawResponse as { parsed?: unknown } | undefined)?.parsed
      ) ??
      normalizeRouterOutput(safeJsonParse(rawText)) ??
      fallbackRouterOutput(latestUserInput);

    await SimpleLLMLogger.logLLMStep(
      "preWebRouter",
      extractSystemPrompt(messages),
      extractUserPrompt(messages),
      extractOutputContent(parsedResult),
      requestInfo
    );
  } catch (error) {
    console.error("Error in preWebRouter:", error);
    parsedResult = fallbackRouterOutput(latestUserInput);
  }

  const decision = computeDecision(parsedResult);
  logRouterDecision(parsedResult, decision);

  const pendingWebGenerationRequest = toPendingRequest(
    parsedResult,
    latestUserInput,
    decision,
    decision === "ASK_USER" ? "pending" : decision === "AUTO_GENERATE" ? "confirmed" : "rejected"
  );

  if (decision === "ASK_USER") {
    return {
      pendingWebGenerationRequest,
      next: "replyToGeneralInput",
    };
  }

  if (decision === "AUTO_GENERATE") {
    return {
      pendingWebGenerationRequest,
      next: "analyzeRequirements",
    };
  }

  return {
    pendingWebGenerationRequest,
    next: "replyToGeneralInput",
  };
}
