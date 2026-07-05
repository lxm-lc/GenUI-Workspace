import { LangGraphRunnableConfig } from "@langchain/langgraph";
import { OpenCanvasGraphAnnotation } from "../../state";
import {
  formatArtifactContent,
  getModelFromConfig,
  isUsingO1MiniModel,
} from "@/utils";
import { getArtifactContent } from "@opencanvas/shared/utils/artifacts";
import {
  GET_TITLE_TYPE_REWRITE_ARTIFACT,
  OPTIONALLY_UPDATE_META_PROMPT,
} from "../../prompts";
import { OPTIONALLY_UPDATE_ARTIFACT_META_SCHEMA } from "./schemas";
import { getFormattedReflections } from "@/utils";
import { z } from "zod";
import { isArtifactCodeContent } from "@opencanvas/shared/utils/artifacts";

type ArtifactMeta = z.infer<typeof OPTIONALLY_UPDATE_ARTIFACT_META_SCHEMA>;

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

function normalizeLanguage(
  value: string | undefined,
  fallback: ArtifactMeta["language"]
): ArtifactMeta["language"] {
  if (!value) {
    return fallback;
  }

  const normalized = value.trim().toLowerCase();
  const allowedLanguages: ArtifactMeta["language"][] = [
    "typescript",
    "javascript",
    "cpp",
    "java",
    "php",
    "python",
    "html",
    "sql",
    "json",
    "rust",
    "xml",
    "clojure",
    "csharp",
    "other",
  ];

  return allowedLanguages.includes(normalized as ArtifactMeta["language"])
    ? (normalized as ArtifactMeta["language"])
    : fallback;
}

function parseMetaFromJson(rawText: string): Partial<ArtifactMeta> | null {
  const trimmed = rawText.trim();
  if (!trimmed.startsWith("{")) {
    return null;
  }

  try {
    const parsed = JSON.parse(trimmed) as Partial<ArtifactMeta>;
    if (parsed && typeof parsed === "object") {
      return parsed;
    }
  } catch {
    return null;
  }

  return null;
}

function parseMetaFromText(
  rawText: string,
  currentTitle: string | undefined,
  currentLanguage: ArtifactMeta["language"]
): ArtifactMeta {
  const parsedJson = parseMetaFromJson(rawText);
  if (parsedJson) {
    return {
      type: "text",
      title: parsedJson.title?.trim() || currentTitle || undefined,
      language: normalizeLanguage(parsedJson.language, currentLanguage),
    };
  }

  const titleMatch = rawText.match(/title\s*[:：]\s*(.+)/i);
  const typeMatch = rawText.match(/artifact\s*type\s*[:：]\s*(text|code)/i);
  const languageMatch = rawText.match(/language\s*[:：]\s*([a-z0-9#+-]+)/i);

  return {
    type: "text",
    title: titleMatch?.[1]?.trim() || currentTitle || undefined,
    language: normalizeLanguage(
      typeMatch?.[1]?.toLowerCase() === "code"
        ? languageMatch?.[1]
        : undefined,
      currentLanguage
    ),
  };
}

function buildPrompt(
  currentArtifactContent: Awaited<ReturnType<typeof getArtifactContent>>,
  memoriesAsString: string
): string {
  const artifactPrompt = GET_TITLE_TYPE_REWRITE_ARTIFACT.replace(
    "{artifact}",
    formatArtifactContent(currentArtifactContent, true)
  );

  const contextPrompt = OPTIONALLY_UPDATE_META_PROMPT.replace(
    "{artifactType}",
    currentArtifactContent.type
  ).replace(
    "{artifactTitle}",
    currentArtifactContent.title
      ? `Current artifact title: ${currentArtifactContent.title}`
      : "Current artifact title: (none)"
  );

  return [
    artifactPrompt,
    contextPrompt,
    memoriesAsString,
    `IMPORTANT OUTPUT RULES:
- Return only valid JSON.
- Return exactly three keys: type, title, and language.
- If the title should not change, return the current title.
- Use language "other" unless you are definitely updating a code artifact.`,
  ].join("\n\n");
}

function normalizeMeta(
  result: Partial<ArtifactMeta> | null | undefined,
  rawText: string,
  currentArtifactContent: Awaited<ReturnType<typeof getArtifactContent>>
): ArtifactMeta {
  const fallbackLanguage: ArtifactMeta["language"] = isArtifactCodeContent(
    currentArtifactContent
  )
    ? currentArtifactContent.language
    : "other";

  if (!result) {
    return parseMetaFromText(
      rawText,
      currentArtifactContent.title,
      fallbackLanguage
    );
  }

  const parsedTitle = result.title?.trim();
  const parsedLanguage = result.language
    ? normalizeLanguage(result.language, fallbackLanguage)
    : fallbackLanguage;

  return {
    type: "text",
    title: parsedTitle || currentArtifactContent.title || undefined,
    language: parsedLanguage,
  };
}

export async function optionallyUpdateArtifactMeta(
  state: typeof OpenCanvasGraphAnnotation.State,
  config: LangGraphRunnableConfig
): Promise<ArtifactMeta> {
  const toolCallingModel = (await getModelFromConfig(config, {
    temperature: 0.4,
    isToolCalling: true,
  }))
    .withStructuredOutput(OPTIONALLY_UPDATE_ARTIFACT_META_SCHEMA, {
      name: "optionallyUpdateArtifactMeta",
      includeRaw: true,
    })
    .withConfig({ runName: "optionally_update_artifact_meta" });

  const memoriesAsString = await getFormattedReflections(config);

  const currentArtifactContent = state.artifact
    ? getArtifactContent(state.artifact)
    : undefined;
  if (!currentArtifactContent) {
    throw new Error("No artifact found");
  }

  const optionallyUpdateArtifactMetaPrompt = buildPrompt(
    currentArtifactContent,
    memoriesAsString
  );

  const recentHumanMessage = state._messages.findLast(
    (message) => message.getType() === "human"
  );
  if (!recentHumanMessage) {
    throw new Error("No recent human message found");
  }

  const isO1MiniModel = isUsingO1MiniModel(config);

  try {
    const optionallyUpdateArtifactResponse = (await toolCallingModel.invoke([
      {
        role: isO1MiniModel ? "user" : "system",
        content: optionallyUpdateArtifactMetaPrompt,
      },
      recentHumanMessage,
    ])) as {
      raw?: unknown;
      parsed?: Partial<ArtifactMeta> | null;
    };

    const rawText = getRawText(
      optionallyUpdateArtifactResponse?.raw ??
        optionallyUpdateArtifactResponse?.parsed
    );

    return normalizeMeta(
      optionallyUpdateArtifactResponse?.parsed,
      rawText,
      currentArtifactContent
    );
  } catch (error) {
    console.warn(
      "optionallyUpdateArtifactMeta failed; falling back to current artifact metadata:",
      error
    );

    return {
      type: "text",
      title: currentArtifactContent.title || undefined,
      language: isArtifactCodeContent(currentArtifactContent)
        ? currentArtifactContent.language
        : "other",
    };
  }
}
