import {
  ROUTE_QUERY_PROMPT,
  ROUTE_QUERY_OPTIONS_HAS_ARTIFACTS,
  ROUTE_QUERY_OPTIONS_HAS_HTML_ARTIFACTS,
  ROUTE_QUERY_OPTIONS_NO_ARTIFACTS,
  CURRENT_ARTIFACT_PROMPT,
  NO_ARTIFACT_PROMPT,
} from "../../prompts";
import { OpenCanvasGraphAnnotation } from "../../state";
import {
  formatArtifactContentWithTemplate,
  getModelFromConfig,
  createContextDocumentMessages,
  getRequirementsContext,
} from "@/utils";
import { LangGraphRunnableConfig } from "@langchain/langgraph";
import {
  getArtifactContent,
  isArtifactMarkdownContent,
} from "@opencanvas/shared/utils/artifacts";
import { isHtmlArtifactSource } from "@opencanvas/shared/utils/html";
import z from "zod";
import { BaseMessage } from "@langchain/core/messages";
import { traceable } from "langsmith/traceable";

interface DynamicDeterminePathParams {
  state: typeof OpenCanvasGraphAnnotation.State;
  newMessages: BaseMessage[];
  config: LangGraphRunnableConfig;
}

/**
 * Dynamically determines the path to take using an LLM.
 */
async function dynamicDeterminePathFunc({
  state,
  newMessages,
  config,
}: DynamicDeterminePathParams) {
  const requirementsContext = getRequirementsContext(state.analyzedRequirements);

  const currentArtifactContent = state.artifact
    ? getArtifactContent(state.artifact)
    : undefined;
  const currentArtifactSource = currentArtifactContent
    ? isArtifactMarkdownContent(currentArtifactContent)
      ? currentArtifactContent.fullMarkdown
      : currentArtifactContent.code
    : "";
  const isHtmlArtifact = isHtmlArtifactSource(currentArtifactSource);

  type RouteName =
    | "rewriteArtifact"
    | "updateHtmlArtifact"
    | "replyToGeneralInput";

  const allowedRoutes: [RouteName, ...RouteName[]] = currentArtifactContent
    ? isHtmlArtifact
      ? ["updateHtmlArtifact", "rewriteArtifact", "replyToGeneralInput"]
      : ["rewriteArtifact", "replyToGeneralInput"]
    : ["rewriteArtifact", "replyToGeneralInput"];

  // Call model and decide if we need to respond to a users query, or generate a new artifact
  const formattedPrompt = ROUTE_QUERY_PROMPT.replace(
    "{artifactOptions}",
    currentArtifactContent
      ? isHtmlArtifact
        ? ROUTE_QUERY_OPTIONS_HAS_HTML_ARTIFACTS
        : ROUTE_QUERY_OPTIONS_HAS_ARTIFACTS
      : ROUTE_QUERY_OPTIONS_NO_ARTIFACTS
  )
    .replace(
      "{recentMessages}",
      state._messages
        .slice(-3)
        .map((message) => `${message.getType()}: ${message.content}`)
        .join("\n\n")
    )
    .replace(
      "{currentArtifactPrompt}",
      currentArtifactContent
        ? formatArtifactContentWithTemplate(
          CURRENT_ARTIFACT_PROMPT,
          currentArtifactContent,
          true
        )
        : NO_ARTIFACT_PROMPT
    )
    .replace(
      "{requirementsAnalysis}",
      requirementsContext || "No requirements analysis provided."
    );

  const model = await getModelFromConfig(config, {
    temperature: 0,
    isToolCalling: true,
  });

  const schema = z.object({
    route: z
      .enum(allowedRoutes)
      .describe("The route to take based on the user's query."),
  });

  const modelWithTool = model.bindTools(
    [
      {
        name: "route_query",
        description: "The route to take based on the user's query.",
        schema,
      },
    ],
    {
      tool_choice: "route_query",
    }
  );

  const contextDocumentMessages = await createContextDocumentMessages(config);
  const result = await modelWithTool.invoke([
    ...contextDocumentMessages,
    ...(newMessages.length ? newMessages : []),
    {
      role: "user",
      content: formattedPrompt,
    },
  ]);

  return result.tool_calls?.[0]?.args as z.infer<typeof schema> | undefined;
}

export const dynamicDeterminePath = traceable(dynamicDeterminePathFunc, {
  name: "dynamic_determine_path",
});
