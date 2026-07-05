import { LangGraphRunnableConfig } from "@langchain/langgraph";
import {
    getArtifactContent,
} from "@opencanvas/shared/utils/artifacts";
import {
    formatArtifactContentWithTemplate,
    getFormattedReflections,
    getModelFromConfig,
} from "@/utils";
import { RequirementsAnalysis } from "@opencanvas/shared/types";
import { REQUIREMENTS_ANALYSIS_PROMPT, CURRENT_ARTIFACT_PROMPT } from "../prompts";
import {
    OpenCanvasGraphAnnotation,
    OpenCanvasGraphReturnType,
} from "../state";
import { z } from "zod";
import { SimpleLLMLogger, extractSystemPrompt, extractUserPrompt, extractOutputContent, extractRequestInfo } from "../utils/llm-logger";

const REQUIREMENT_TEXT_KEYS = [
    "name",
    "title",
    "label",
    "text",
    "content",
    "purpose",
    "description",
    "functionality",
    "summary",
    "value",
    "detail",
    "details",
    "note",
    "notes",
] as const;

const flexibleRequirementValueSchema = z.union([
    z.string(),
    z.record(z.unknown()),
    z.array(z.union([z.string(), z.record(z.unknown())])),
]);

const requirementsAnalysisSchema = z.object({
    mainGoal: flexibleRequirementValueSchema.describe("The main goal or objective of the HTML page to be created"),
    keyFeatures: flexibleRequirementValueSchema.describe("Key features and components of the HTML page, including layout structure, navigation, and main content areas"),
    technicalRequirements: flexibleRequirementValueSchema.describe("Technical requirements including HTML structure, CSS styling, JavaScript functionality, and any required libraries or frameworks"),
    preferences: flexibleRequirementValueSchema.describe("Design preferences including color schemes, typography, spacing, animations, and overall visual style"),
    considerations: flexibleRequirementValueSchema.describe("Accessibility requirements, responsive design breakpoints, cross-browser compatibility, performance optimization, and other technical considerations"),
    uiComponents: flexibleRequirementValueSchema.describe("Detailed UI components needed, including buttons, forms, cards, modals, navigation elements, and other interactive elements"),
    interactions: flexibleRequirementValueSchema.describe("Specific user interactions and behaviors, including hover effects, click actions, form validations, animations, and transitions"),
    dataVisualization: flexibleRequirementValueSchema.describe("Data visualization requirements, including charts, graphs, tables, or other data display components if needed"),
    responsiveLayouts: flexibleRequirementValueSchema.describe("Responsive design requirements for different screen sizes and devices"),
    accessibilityFeatures: flexibleRequirementValueSchema.describe("Accessibility features including ARIA attributes, keyboard navigation, screen reader support, and color contrast requirements"),
});

type RequirementsAnalysisResponse = z.infer<typeof requirementsAnalysisSchema>;

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanRequirementText(value: string): string | undefined {
    const normalized = value.replace(/\s+/g, " ").trim();
    return normalized ? normalized : undefined;
}

function humanizeRequirementKey(key: string): string {
    const acronyms = new Set(["ui", "api", "aria", "css", "html", "js", "ux", "seo", "svg", "pdf", "json"]);
    return key
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .replace(/[_-]+/g, " ")
        .split(/\s+/)
        .filter(Boolean)
        .map((part) => {
            const lower = part.toLowerCase();
            if (acronyms.has(lower)) {
                return lower.toUpperCase();
            }
            return lower.charAt(0).toUpperCase() + lower.slice(1);
        })
        .join(" ");
}

function toRequirementText(value: unknown): string | undefined {
    if (typeof value === "string") {
        return cleanRequirementText(value);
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

function summarizeRequirementObject(value: Record<string, unknown>): string | undefined {
    const preferredPairs: Array<[string, string]> = [
        ["name", "purpose"],
        ["title", "description"],
        ["label", "description"],
        ["content", "description"],
        ["name", "description"],
        ["title", "purpose"],
        ["label", "purpose"],
        ["functionality", "details"],
        ["name", "details"],
    ];

    for (const [primaryKey, secondaryKey] of preferredPairs) {
        const primaryValue = toRequirementText(value[primaryKey]);
        const secondaryValue = toRequirementText(value[secondaryKey]);

        if (primaryValue && secondaryValue) {
            return `${primaryValue}: ${secondaryValue}`;
        }
    }

    for (const key of REQUIREMENT_TEXT_KEYS) {
        const textValue = toRequirementText(value[key]);
        if (textValue) {
            return textValue;
        }
    }

    return undefined;
}

function flattenRequirementValue(value: unknown, parentKeys: string[] = []): string[] {
    const directText = toRequirementText(value);
    if (directText) {
        return [directText];
    }

    if (Array.isArray(value)) {
        return value.flatMap((item) => flattenRequirementValue(item, parentKeys));
    }

    if (!isPlainObject(value)) {
        return value == null ? [] : [String(value)];
    }

    const summarized = summarizeRequirementObject(value);
    if (summarized) {
        if (parentKeys.length === 0) {
            return [summarized];
        }

        const parentLabel = humanizeRequirementKey(parentKeys[parentKeys.length - 1]);
        return [`${parentLabel}: ${summarized}`];
    }

    const flattenedEntries = Object.entries(value).flatMap(([key, childValue]) => {
        const childEntries = flattenRequirementValue(childValue, [...parentKeys, key]);
        if (childEntries.length === 0) {
            return [];
        }

        const keyLabel = humanizeRequirementKey(key);
        return childEntries.map((entry) => {
            const normalizedEntry = cleanRequirementText(entry) || "";
            if (!normalizedEntry) {
                return "";
            }

            const loweredEntry = normalizedEntry.toLowerCase();
            const loweredLabel = keyLabel.toLowerCase();
            if (
                loweredEntry.startsWith(`${loweredLabel}:`) ||
                loweredEntry.startsWith(`${loweredLabel} -`)
            ) {
                return normalizedEntry;
            }

            return `${keyLabel}: ${normalizedEntry}`;
        });
    });

    return flattenedEntries
        .map((entry) => cleanRequirementText(entry))
        .filter((entry): entry is string => Boolean(entry));
}

function dedupeRequirementEntries(values: string[]): string[] {
    const seen = new Set<string>();
    const output: string[] = [];

    for (const value of values) {
        const normalized = cleanRequirementText(value);
        if (!normalized) {
            continue;
        }

        const dedupeKey = normalized.toLowerCase();
        if (seen.has(dedupeKey)) {
            continue;
        }

        seen.add(dedupeKey);
        output.push(normalized);
    }

    return output;
}

function normalizeRequirementList(value: unknown): string[] {
    return dedupeRequirementEntries(flattenRequirementValue(value));
}

function normalizeRequirementGoal(value: unknown): string {
    return normalizeRequirementList(value)[0] || "";
}

function normalizeRequirementsAnalysis(
    value: RequirementsAnalysisResponse
): RequirementsAnalysis {
    return {
        mainGoal: normalizeRequirementGoal(value.mainGoal),
        keyFeatures: normalizeRequirementList(value.keyFeatures),
        technicalRequirements: normalizeRequirementList(value.technicalRequirements),
        preferences: normalizeRequirementList(value.preferences),
        considerations: normalizeRequirementList(value.considerations),
        uiComponents: normalizeRequirementList(value.uiComponents),
        interactions: normalizeRequirementList(value.interactions),
        dataVisualization: normalizeRequirementList(value.dataVisualization),
        responsiveLayouts: normalizeRequirementList(value.responsiveLayouts),
        accessibilityFeatures: normalizeRequirementList(value.accessibilityFeatures),
    };
}

export const analyzeRequirements = async (
    state: typeof OpenCanvasGraphAnnotation.State,
    config: LangGraphRunnableConfig
): Promise<OpenCanvasGraphReturnType> => {
    const requestInfo = extractRequestInfo(config);
    const modelWithTool = (await getModelFromConfig(config, {
        temperature: 0,
        isToolCalling: true,
    }))
        .withStructuredOutput(requirementsAnalysisSchema, {
            name: "analyze_requirements",
        })
        .withConfig({ runName: "analyze_requirements" });

    const currentArtifactContent = state.artifact
        ? getArtifactContent(state.artifact)
        : undefined;

    const memoriesAsString = await getFormattedReflections(config);

    // Format the prompt with the actual values
    const formattedPrompt = REQUIREMENTS_ANALYSIS_PROMPT
        .replace("{reflections}", memoriesAsString)
        .replace("{recentArtifact}", currentArtifactContent ? formatArtifactContentWithTemplate(
            CURRENT_ARTIFACT_PROMPT,
            currentArtifactContent
        ) : "No artifact found");

    const recentHumanMessage = state._messages.findLast(
        (message) => message.getType() === "human"
    );
    if (!recentHumanMessage) {
        throw new Error("No recent human message found");
    }

    // console.log("formattedPrompt", formattedPrompt);

    const messages = [
        {
            role: "system",
            content: formattedPrompt,
        },
        recentHumanMessage,
    ];

    let response;
    try {
        response = await modelWithTool.invoke(messages);

        // Log the LLM call with simplified format
        await SimpleLLMLogger.logLLMStep(
            "analyzeRequirements",
            extractSystemPrompt(messages),
            extractUserPrompt(messages),
            extractOutputContent(response),
            requestInfo
        );
    } catch (e) {
        console.error("Error in analyzeRequirements:", e);
        throw e;
    }

    const analyzedRequirements = normalizeRequirementsAnalysis(response);

    console.log("analyzedRequirements", analyzedRequirements);

    // Return the analyzed requirements in the expected format
    return {
        analyzedRequirements: {
            mainGoal: analyzedRequirements?.mainGoal || "",
            keyFeatures: analyzedRequirements?.keyFeatures || [],
            technicalRequirements: analyzedRequirements?.technicalRequirements || [],
            preferences: analyzedRequirements?.preferences || [],
            considerations: analyzedRequirements?.considerations || [],
            uiComponents: analyzedRequirements?.uiComponents || [],
            interactions: analyzedRequirements?.interactions || [],
            dataVisualization: analyzedRequirements?.dataVisualization || [],
            responsiveLayouts: analyzedRequirements?.responsiveLayouts || [],
            accessibilityFeatures: analyzedRequirements?.accessibilityFeatures || [],
        }
    };
}; 
