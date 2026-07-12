import { LangGraphRunnableConfig } from "@langchain/langgraph";
import {
  getArtifactContent,
  isArtifactMarkdownContent,
} from "@opencanvas/shared/utils/artifacts";
import {
  isHtmlArtifactSource,
  normalizeHtmlSource,
} from "@opencanvas/shared/utils/html";
import {
  ArtifactCodeV3,
  ArtifactMarkdownV3,
  ArtifactV3,
  HtmlWorkspaceState,
} from "@opencanvas/shared/types";
import { getStringFromContent } from "@/utils";
import {
  getFormattedReflections,
  getModelFromConfig,
  getRequirementsContext,
  optionallyGetSystemPromptFromConfig,
  isUsingO1MiniModel,
} from "@/utils";
import { UPDATE_HTML_ARTIFACT_PROMPT } from "../../prompts";
import {
  OpenCanvasGraphAnnotation,
  OpenCanvasGraphReturnType,
} from "../../state";
import { SimpleLLMLogger, extractSystemPrompt, extractUserPrompt, extractOutputContent, extractRequestInfo } from "../../utils/llm-logger";
import { VALIDATION_HTML_PROMPT } from "../../prompts";
import { z } from "zod";
import { format as formatHtml } from "prettier";
import { rewriteArtifact } from "../rewrite-artifact/index";

const HTML_PATCH_SCHEMA = z.object({
  startLine: z.number().int().positive(),
  endLine: z.number().int().positive(),
  replacement: z.string(),
});

const HTML_EDIT_RESPONSE_SCHEMA = z
  .object({
    mode: z.enum(["patch", "replace"]),
    patches: z.array(HTML_PATCH_SCHEMA).default([]),
    updatedHtml: z.string().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.mode === "patch" && value.patches.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Patch mode requires at least one patch.",
      });
    }

    if (value.mode === "replace" && !value.updatedHtml?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Replace mode requires updatedHtml.",
      });
    }
  });

function getHtmlArtifactSource(
  currentArtifactContent: ArtifactMarkdownV3 | ArtifactCodeV3
): string {
  const rawContent = isArtifactMarkdownContent(currentArtifactContent)
    ? currentArtifactContent.fullMarkdown
    : currentArtifactContent.code;

  return normalizeHtmlSource(rawContent);
}

async function prettyFormatHtmlSource(source: string): Promise<string> {
  try {
    const formatted = await formatHtml(source, {
      parser: "html",
    });
    return formatted.trimEnd();
  } catch {
    return source.trim();
  }
}

function addLineNumbers(source: string): string {
  const lines = source.split(/\r?\n/);
  const width = Math.max(String(lines.length).length, 3);
  return lines
    .map((line, index) => `${String(index + 1).padStart(width, "0")}: ${line}`)
    .join("\n");
}

function applyHtmlPatches(
  formattedHtml: string,
  patches: z.infer<typeof HTML_PATCH_SCHEMA>[]
): string {
  const lines = formattedHtml.split(/\r?\n/);
  const orderedPatches = [...patches].sort((left, right) => {
    if (right.startLine !== left.startLine) {
      return right.startLine - left.startLine;
    }

    return right.endLine - left.endLine;
  });

  for (const patch of orderedPatches) {
    if (patch.endLine < patch.startLine) {
      throw new Error(
        `Invalid patch range ${patch.startLine}-${patch.endLine}`
      );
    }

    if (patch.startLine < 1 || patch.endLine > lines.length) {
      throw new Error(
        `Patch range ${patch.startLine}-${patch.endLine} is outside the source HTML`
      );
    }

    const replacementLines = patch.replacement.replace(/\r\n/g, "\n").split("\n");
    lines.splice(
      patch.startLine - 1,
      patch.endLine - patch.startLine + 1,
      ...replacementLines
    );
  }

  return lines.join("\n");
}

async function validateAndFixHtml(
  html: string,
  smallModel: any,
  requestInfo: { threadId?: string; requestId: string; timestamp: string }
): Promise<string> {
  const messages = [
    { role: "system", content: VALIDATION_HTML_PROMPT },
    { role: "user", content: html },
  ];

  let validationResponse;
  try {
    validationResponse = await smallModel.invoke(messages);
  } finally {
    await SimpleLLMLogger.logLLMStep(
      "validateHtmlAfterPatch",
      extractSystemPrompt(messages),
      extractUserPrompt(messages),
      extractOutputContent(validationResponse),
      requestInfo
    );
  }

  return validationResponse.content as string;
}

export const updateHtmlArtifact = async (
  state: typeof OpenCanvasGraphAnnotation.State,
  config: LangGraphRunnableConfig
): Promise<OpenCanvasGraphReturnType> => {
  const requestInfo = extractRequestInfo(config);
  const currentArtifactContent = state.artifact
    ? getArtifactContent(state.artifact)
    : undefined;

  if (!currentArtifactContent) {
    throw new Error("No artifact found");
  }

  const currentHtmlSource = getHtmlArtifactSource(currentArtifactContent);
  if (!isHtmlArtifactSource(currentHtmlSource)) {
    console.warn("Current artifact is not detected as HTML. Falling back.");
    return await rewriteArtifact(state, config);
  }

  const smallModel = await getModelFromConfig(config, {
    temperature: 0.2,
  });
  const structuredModel = smallModel.withStructuredOutput(
    HTML_EDIT_RESPONSE_SCHEMA,
    {
      includeRaw: true,
    }
  );

  const formattedCurrentHtml = await prettyFormatHtmlSource(currentHtmlSource);
  const numberedHtml = addLineNumbers(formattedCurrentHtml);
  const memoriesAsString = await getFormattedReflections(config);
  const requirementsContext = getRequirementsContext(state.analyzedRequirements);
  const userRequest = getStringFromContent(
    state._messages.findLast((message) => message.getType() === "human")
      ?.content ?? ""
  );
  const userSystemPrompt = optionallyGetSystemPromptFromConfig(config);

  const formattedPrompt = UPDATE_HTML_ARTIFACT_PROMPT.replace(
    "{numberedHtml}",
    numberedHtml
  )
    .replace("{userRequest}", userRequest)
    .replace("{requirementsContext}", requirementsContext || "No requirements analysis found.")
    .replace("{reflections}", memoriesAsString);

  const fullSystemPrompt = userSystemPrompt
    ? `${userSystemPrompt}\n${formattedPrompt}`
    : formattedPrompt;

  const messages = [
    {
      role: isUsingO1MiniModel(config) ? "user" : "system",
      content: fullSystemPrompt,
    },
    ...state._messages.slice(0, -1),
  ];

  let editResponse;
  try {
    editResponse = await structuredModel.invoke(messages);
  } catch (error) {
    console.warn("HTML patch generation failed; falling back to rewriteArtifact", error);
    return await rewriteArtifact(state, config);
  } finally {
    await SimpleLLMLogger.logLLMStep(
      "updateHtmlArtifact",
      extractSystemPrompt(messages),
      extractUserPrompt(messages),
      extractOutputContent(editResponse),
      requestInfo
    );
  }

  const parsed = editResponse?.parsed as
    | z.infer<typeof HTML_EDIT_RESPONSE_SCHEMA>
    | undefined;

  if (!parsed) {
    console.warn("No parsed HTML edit response found; falling back to rewriteArtifact");
    return await rewriteArtifact(state, config);
  }

  let updatedHtmlSource = "";

  try {
    if (parsed.mode === "patch") {
      updatedHtmlSource = applyHtmlPatches(
        formattedCurrentHtml,
        parsed.patches
      );
    } else {
      updatedHtmlSource = parsed.updatedHtml?.trim() || "";
    }
  } catch (error) {
    console.warn("Failed to apply HTML patches; falling back to rewriteArtifact", error);
    return await rewriteArtifact(state, config);
  }

  if (!updatedHtmlSource.trim()) {
    console.warn("HTML update produced empty output; falling back to rewriteArtifact");
    return await rewriteArtifact(state, config);
  }

  const validatedHtml = normalizeHtmlSource(
    await validateAndFixHtml(updatedHtmlSource, smallModel, requestInfo)
  );

  const nextContent: ArtifactMarkdownV3 | ArtifactCodeV3 = isArtifactMarkdownContent(
    currentArtifactContent
  )
    ? {
        ...currentArtifactContent,
        index: state.artifact.contents.length + 1,
        fullMarkdown: validatedHtml,
      }
    : {
        ...currentArtifactContent,
        index: state.artifact.contents.length + 1,
        code: validatedHtml,
      };

  const nextArtifact: ArtifactV3 = {
    ...state.artifact,
    currentIndex: state.artifact.contents.length + 1,
    contents: [...state.artifact.contents, nextContent],
  };

  return {
    artifact: nextArtifact,
    htmlWorkspace: { candidates: [] } as HtmlWorkspaceState,
  };
};
