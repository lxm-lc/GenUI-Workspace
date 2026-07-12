import { z } from "zod";
import { OpenCanvasGraphAnnotation } from "../../state";
import {
  getRequirementsContext,
  optionallyGetSystemPromptFromConfig,
  getFormattedReflections,
  getModelFromConfig,
} from "@/utils";
import { LangGraphRunnableConfig } from "@langchain/langgraph";
import { webDSLSchema } from "./schemas";
import { validateState } from "../rewrite-artifact/utils";
import { buildPrompt } from "./utils";
import { isArtifactMarkdownContent } from "@opencanvas/shared/utils/artifacts";
import {
  SimpleLLMLogger,
  extractSystemPrompt,
  extractUserPrompt,
  extractOutputContent,
  extractRequestInfo,
} from "@/open-canvas/utils/llm-logger";

type WebDSL = z.infer<typeof webDSLSchema>;

function getRawText(raw: unknown): string {
  if (typeof raw === "string") {
    return raw;
  }

  if (Array.isArray(raw)) {
    return raw.map(getRawText).filter(Boolean).join("\n");
  }

  if (!raw || typeof raw !== "object") {
    return "";
  }

  const record = raw as Record<string, unknown>;
  if (typeof record.text === "string") {
    return record.text;
  }

  if (typeof record.content === "string") {
    return record.content;
  }

  if (Array.isArray(record.content)) {
    return getRawText(record.content);
  }

  if (record.content != null) {
    return getRawText(record.content);
  }

  if ("raw" in record) {
    return getRawText(record.raw);
  }

  if ("parsed" in record) {
    return getRawText(record.parsed);
  }

  return "";
}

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

function toStringValue(value: unknown): string | undefined {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed || undefined;
  }

  if (
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "bigint"
  ) {
    return String(value);
  }

  return undefined;
}

function ensureFunctionality(element: Record<string, unknown>): string {
  const current = toStringValue(element.functionality);
  if (current) {
    return current;
  }

  const parts: string[] = [];
  const elementType = toStringValue(element.elementType);
  const content = toStringValue(element.content);
  const id = toStringValue(element.id);
  const role = element.attributes && typeof element.attributes === "object"
    ? toStringValue((element.attributes as Record<string, unknown>).role)
    : undefined;

  if (elementType) {
    parts.push(`Implements a ${elementType}`);
  } else {
    parts.push("Represents a UI element");
  }

  if (content) {
    parts.push(`with visible content "${content}"`);
  }

  if (role) {
    parts.push(`and exposes a ${role} role`);
  }

  if (id) {
    parts.push(`for the ${id} region`);
  }

  return parts.join(" ");
}

function normalizeElement(element: Record<string, unknown>): Record<string, unknown> {
  const normalized: Record<string, unknown> = {
    ...element,
  };

  if (normalized.parentId == null || normalized.parentId === "") {
    delete normalized.parentId;
  }

  normalized.functionality = ensureFunctionality(normalized);

  return normalized;
}

function normalizeWebDSL(webDSL: unknown): WebDSL | undefined {
  if (!webDSL || typeof webDSL !== "object" || Array.isArray(webDSL)) {
    return undefined;
  }

  const record = webDSL as Record<string, unknown>;
  const elements = Array.isArray(record.elements)
    ? record.elements
        .filter((element): element is Record<string, unknown> => {
          return typeof element === "object" && element !== null && !Array.isArray(element);
        })
        .map(normalizeElement)
    : [];

  const normalized = {
    ...record,
    elements,
  };

  const parsed = webDSLSchema.safeParse(normalized);
  if (parsed.success) {
    return parsed.data;
  }

  return undefined;
}

function fallbackWebDSL(rawText: string, existingArtifactTitle?: string): WebDSL {
  const title = existingArtifactTitle?.trim() || "Generated Web Experience";
  const description =
    "A generated interactive web experience based on the user's requirements.";

  return {
    description,
    metadata: {
      title,
      metaDescription: description,
      viewport: "width=device-width, initial-scale=1.0",
    },
    states: [
      {
        name: "isLoading",
        initialValue: "true",
        description: "Controls the initial loading state while the page is being prepared.",
      },
    ],
    elements: [
      {
        id: "appShell",
        elementType: "div",
        className: ["min-h-screen"],
        functionality: rawText ? "Primary application shell derived from the model output." : "Primary application shell for the generated page.",
      },
    ],
    flows: [
      {
        name: "Initial Load",
        description: "The page loads and presents the main interface.",
        steps: ["Render the application shell", "Show the generated content", "Enable user interaction"],
      },
    ],
  };
}

function parseWebDSLResponse(rawValue: unknown, currentTitle?: string): WebDSL {
  const rawText = getRawText(rawValue);
  const parsed =
    (rawValue && typeof rawValue === "object" && "parsed" in rawValue
      ? normalizeWebDSL((rawValue as { parsed?: unknown }).parsed)
      : undefined) ??
    normalizeWebDSL(rawValue) ??
    normalizeWebDSL(safeJsonParse(rawText));

  if (parsed) {
    return parsed;
  }

  return fallbackWebDSL(rawText, currentTitle);
}

export async function generateWebDSL(
  state: typeof OpenCanvasGraphAnnotation.State,
  config: LangGraphRunnableConfig
): Promise<Partial<typeof OpenCanvasGraphAnnotation.State>> {
  const requestInfo = extractRequestInfo(config);
  const model = await getModelFromConfig(config);
  const modelWithTool = model.withStructuredOutput(webDSLSchema, {
    includeRaw: true,
  });

  const { currentArtifactContent, recentHumanMessage } = validateState(state);

  const memoriesAsString = await getFormattedReflections(config);
  const artifactContent = isArtifactMarkdownContent(currentArtifactContent)
    ? currentArtifactContent.fullMarkdown
    : currentArtifactContent.code;

  const plannedWebGenerationContext =
    state.pendingWebGenerationRequest?.plannedWebGeneration
      ? `\nPlanned Web Generation: ${state.pendingWebGenerationRequest.plannedWebGeneration}`
      : "";
  const requirements =
    getRequirementsContext(state.analyzedRequirements) +
    plannedWebGenerationContext;
  const userSystemPrompt = optionallyGetSystemPromptFromConfig(config);
  const formattedPrompt = buildPrompt({
    artifactContent,
    memoriesAsString,
    requirementsAnalysis: requirements,
  });

  const fullSystemPrompt = userSystemPrompt
    ? `${userSystemPrompt}\n${formattedPrompt}`
    : formattedPrompt;

  const messages = [
    { role: "system", content: fullSystemPrompt },
    recentHumanMessage,
  ];

  try {
    const response = await modelWithTool.invoke(messages);
    const generatedDSL = parseWebDSLResponse(
      response,
      currentArtifactContent.title
    );

    await SimpleLLMLogger.logLLMStep(
      "generateWebDSL",
      extractSystemPrompt(messages),
      extractUserPrompt(messages),
      extractOutputContent(generatedDSL),
      requestInfo
    );

    return {
      webDSL: generatedDSL,
    };
  } catch (error) {
    console.error("Error generating or parsing Web DSL:", error);

    const fallbackDSL = fallbackWebDSL(
      "",
      currentArtifactContent.title
    );

    await SimpleLLMLogger.logLLMStep(
      "generateWebDSLFallback",
      extractSystemPrompt(messages),
      extractUserPrompt(messages),
      extractOutputContent(fallbackDSL),
      requestInfo
    );

    return {
      webDSL: fallbackDSL,
    };
  }
}
