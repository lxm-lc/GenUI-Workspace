const AZURE_MODELS = [
    {
        name: "azure/gpt-4o-mini",
        label: "GPT-4o mini (Azure)",
        isNew: false,
        config: {
            provider: "azure_openai",
            temperatureRange: {
                min: 0,
                max: 1,
                default: 0.5,
                current: 0.5,
            },
            maxTokens: {
                min: 1,
                max: 4096,
                default: 4096,
                current: 4096,
            },
        },
    },
];
const OPENAI_MODELS = [
    {
        name: "gpt-5.6-sol",
        label: "GPT-5.6 Sol",
        config: {
            provider: "openai",
            temperatureRange: {
                min: 0,
                max: 2,
                default: 1,
                current: 1,
            },
            maxTokens: {
                min: 1,
                max: 128000,
                default: 16384,
                current: 16384,
            },
        },
        isNew: true,
    },
    {
        name: "gpt-5.6-terra",
        label: "GPT-5.6 Terra",
        config: {
            provider: "openai",
            temperatureRange: {
                min: 0,
                max: 2,
                default: 1,
                current: 1,
            },
            maxTokens: {
                min: 1,
                max: 128000,
                default: 16384,
                current: 16384,
            },
        },
        isNew: true,
    },
    {
        name: "gpt-5.6-luna",
        label: "GPT-5.6 Luna",
        config: {
            provider: "openai",
            temperatureRange: {
                min: 0,
                max: 2,
                default: 1,
                current: 1,
            },
            maxTokens: {
                min: 1,
                max: 128000,
                default: 16384,
                current: 16384,
            },
        },
        isNew: true,
    },
    {
        name: "gpt-4o",
        label: "GPT 4o",
        config: {
            provider: "openai",
            temperatureRange: {
                min: 0,
                max: 1,
                default: 0.5,
                current: 0.5,
            },
            maxTokens: {
                min: 1,
                max: 16384,
                default: 4096,
                current: 4096,
            },
        },
        isNew: false,
    },
    {
        name: "gpt-4o-mini",
        label: "GPT 4o mini",
        config: {
            provider: "openai",
            temperatureRange: {
                min: 0,
                max: 1,
                default: 0.5,
                current: 0.5,
            },
            maxTokens: {
                min: 1,
                max: 16384,
                default: 4096,
                current: 4096,
            },
        },
        isNew: false,
    },
    {
        name: "gpt-4.5-preview",
        label: "GPT 4.5",
        config: {
            provider: "openai",
            temperatureRange: {
                min: 0,
                max: 1,
                default: 0.5,
                current: 0.5,
            },
            maxTokens: {
                min: 1,
                max: 16384,
                default: 4096,
                current: 4096,
            },
        },
        isNew: false,
    },
    {
        name: "o3-mini",
        label: "o3 mini",
        config: {
            provider: "openai",
            temperatureRange: {
                min: 0,
                max: 1,
                default: 0.5,
                current: 0.5,
            },
            maxTokens: {
                min: 1,
                max: 100000,
                default: 4096,
                current: 4096,
            },
        },
        isNew: false,
    },
    {
        name: "o1-mini",
        label: "o1 mini",
        config: {
            provider: "openai",
            temperatureRange: {
                min: 0,
                max: 1,
                default: 0.5,
                current: 0.5,
            },
            maxTokens: {
                min: 1,
                max: 65536,
                default: 8192,
                current: 8192,
            },
        },
        isNew: false,
    },
    {
        name: "o1",
        label: "o1",
        config: {
            provider: "openai",
            temperatureRange: {
                min: 0,
                max: 1,
                default: 0.5,
                current: 0.5,
            },
            maxTokens: {
                min: 1,
                max: 100000,
                default: 4096,
                current: 4096,
            },
        },
        isNew: false,
    },
];
/**
 * Ollama model names _MUST_ be prefixed with `"ollama-"`
 */
const OLLAMA_MODELS = [
    {
        name: "ollama-llama3.3",
        label: "Llama 3.3 70B (local)",
        config: {
            provider: "ollama",
            temperatureRange: {
                min: 0,
                max: 1,
                default: 0.5,
                current: 0.5,
            },
            maxTokens: {
                min: 1,
                max: 2048,
                default: 2048,
                current: 2048,
            },
        },
        isNew: false,
    },
];
const ANTHROPIC_MODELS = [
    {
        name: "claude-sonnet-4-20250514",
        label: "Claude 4 Sonnet",
        config: {
            provider: "anthropic",
            temperatureRange: {
                min: 0,
                max: 1,
                default: 0.5,
                current: 0.5,
            },
            maxTokens: {
                min: 1,
                max: 64000,
                default: 4096,
                current: 4096,
            },
        },
        isNew: false,
    },
    {
        name: "claude-3-7-sonnet-latest",
        label: "Claude 3.7 Sonnet",
        config: {
            provider: "anthropic",
            temperatureRange: {
                min: 0,
                max: 1,
                default: 0.5,
                current: 0.5,
            },
            maxTokens: {
                min: 1,
                max: 64000,
                default: 4096,
                current: 4096,
            },
        },
        isNew: false,
    },
    {
        name: "claude-3-5-sonnet-latest",
        label: "Claude 3.5 Sonnet",
        config: {
            provider: "anthropic",
            temperatureRange: {
                min: 0,
                max: 1,
                default: 0.5,
                current: 0.5,
            },
            maxTokens: {
                min: 1,
                max: 8192,
                default: 4096,
                current: 4096,
            },
        },
        isNew: false,
    },
    {
        name: "claude-3-5-haiku-20241022",
        label: "Claude 3.5 Haiku",
        config: {
            provider: "anthropic",
            temperatureRange: {
                min: 0,
                max: 1,
                default: 0.5,
                current: 0.5,
            },
            maxTokens: {
                min: 1,
                max: 8192,
                default: 4096,
                current: 4096,
            },
        },
        isNew: false,
    },
    {
        name: "claude-3-haiku-20240307",
        label: "Claude 3 Haiku (old)",
        config: {
            provider: "anthropic",
            temperatureRange: {
                min: 0,
                max: 1,
                default: 0.5,
                current: 0.5,
            },
            maxTokens: {
                min: 1,
                max: 4096,
                default: 4096,
                current: 4096,
            },
        },
        isNew: false,
    },
];
const FIREWORKS_MODELS = [
    {
        name: "accounts/fireworks/models/llama-v3p3-70b-instruct",
        label: "Llama 3.3 70B",
        config: {
            provider: "fireworks",
            temperatureRange: {
                min: 0,
                max: 1,
                default: 0.5,
                current: 0.5,
            },
            maxTokens: {
                min: 1,
                max: 16384,
                default: 4096,
                current: 4096,
            },
        },
        isNew: false,
    },
    {
        name: "accounts/fireworks/models/llama-v3p1-70b-instruct",
        label: "Llama 70B (old)",
        config: {
            provider: "fireworks",
            temperatureRange: {
                min: 0,
                max: 1,
                default: 0.5,
                current: 0.5,
            },
            maxTokens: {
                min: 1,
                max: 16384,
                default: 4096,
                current: 4096,
            },
        },
        isNew: false,
    },
    {
        name: "accounts/fireworks/models/deepseek-v3",
        label: "DeepSeek V3",
        config: {
            provider: "fireworks",
            temperatureRange: {
                min: 0,
                max: 1,
                default: 0.5,
                current: 0.5,
            },
            maxTokens: {
                min: 1,
                max: 8000,
                default: 4096,
                current: 4096,
            },
        },
        isNew: false,
    },
    {
        name: "accounts/fireworks/models/deepseek-r1",
        label: "DeepSeek R1",
        config: {
            provider: "fireworks",
            temperatureRange: {
                min: 0,
                max: 1,
                default: 0.5,
                current: 0.5,
            },
            maxTokens: {
                min: 1,
                max: 8000,
                default: 4096,
                current: 4096,
            },
        },
        isNew: false,
    },
];
const GEMINI_MODELS = [
    {
        name: "gemini-1.5-flash",
        label: "Gemini 1.5 Flash",
        config: {
            provider: "google-genai",
            temperatureRange: {
                min: 0,
                max: 1,
                default: 0.5,
                current: 0.5,
            },
            maxTokens: {
                min: 1,
                max: 8192,
                default: 4096,
                current: 4096,
            },
        },
        isNew: false,
    },
    {
        name: "gemini-2.0-flash",
        label: "Gemini 2.0 Flash",
        config: {
            provider: "google-genai",
            temperatureRange: {
                min: 0,
                max: 1,
                default: 0.5,
                current: 0.5,
            },
            maxTokens: {
                min: 1,
                max: 1048576,
                default: 524288,
                current: 524288,
            },
        },
        isNew: false,
    },
    {
        name: "gemini-2.0-flash-thinking-exp-01-21",
        label: "Gemini 2.0 Flash Thinking",
        config: {
            provider: "google-genai",
            temperatureRange: {
                min: 0,
                max: 1,
                default: 0.5,
                current: 0.5,
            },
            maxTokens: {
                min: 1,
                max: 1048576,
                default: 4096,
                current: 4096,
            },
        },
        isNew: false,
    },
    {
        name: "gemini-2.5-flash-lite-preview-06-17",
        label: "Gemini 2.5 Flash Lite Preview",
        config: {
            provider: "google-genai",
            temperatureRange: {
                min: 0,
                max: 1,
                default: 0.5,
                current: 0.5,
            },
            maxTokens: {
                min: 1,
                max: 1048576,
                default: 524288,
                current: 524288,
            },
        },
        isNew: false,
    },
    {
        name: "gemini-2.5-pro",
        label: "Gemini 2.5 Pro Preview",
        config: {
            provider: "google-genai",
            temperatureRange: {
                min: 0,
                max: 1,
                default: 0.5,
                current: 0.5,
            },
            maxTokens: {
                min: 1,
                max: 1048576,
                default: 524288,
                current: 524288,
            },
        },
        isNew: false,
    },
    {
        name: "gemini-2.5-flash",
        label: "Gemini 2.5 Flash Preview",
        config: {
            provider: "google-genai",
            temperatureRange: {
                min: 0,
                max: 1,
                default: 0.5,
                current: 0.5,
            },
            maxTokens: {
                min: 1,
                max: 1048576,
                default: 524288,
                current: 524288,
            },
        },
        isNew: false,
    },
    {
        name: "gemini-3.5-flash",
        label: "Gemini 3.5 Flash",
        config: {
            provider: "google-genai",
            temperatureRange: {
                min: 0,
                max: 2,
                default: 1,
                current: 1,
            },
            maxTokens: {
                min: 1,
                max: 65536,
                default: 16384,
                current: 16384,
            },
        },
        isNew: true,
    },
    {
        name: "gemini-3.1-flash-lite",
        label: "Gemini 3.1 Flash Lite",
        config: {
            provider: "google-genai",
            temperatureRange: {
                min: 0,
                max: 2,
                default: 1,
                current: 1,
            },
            maxTokens: {
                min: 1,
                max: 65536,
                default: 8192,
                current: 8192,
            },
        },
        isNew: true,
    },
];
const GROQ_MODELS = [
    {
        name: "groq/deepseek-r1-distill-llama-70b",
        label: "DeepSeek R1 Llama 70b Distill",
        config: {
            provider: "groq",
            temperatureRange: {
                min: 0,
                max: 1,
                default: 0.5,
                current: 0.5,
            },
            maxTokens: {
                min: 1,
                max: 8000,
                default: 4096,
                current: 4096,
            },
        },
        isNew: false,
    },
];
// Add AWS Bedrock models
const AWS_BEDROCK_MODELS = [
    {
        name: "bedrock/us.anthropic.claude-3-7-sonnet-20250219-v1:0",
        label: "Claude 3.7 Sonnet (AWS Bedrock)",
        config: {
            provider: "bedrock",
            temperatureRange: {
                min: 0,
                max: 1,
                default: 0.5,
                current: 0.5,
            },
            maxTokens: {
                min: 1,
                max: 8192,
                default: 4096,
                current: 4096,
            },
        },
        isNew: false,
    },
];
export const LANGCHAIN_USER_ONLY_MODELS = [
    "o1",
    "gpt-4o",
    "gpt-4.5-preview",
    "claude-3-5-sonnet-latest",
    "claude-3-7-sonnet-latest",
    "gemini-2.0-flash-thinking-exp-01-21",
];
// Models which do NOT support the temperature parameter.
export const TEMPERATURE_EXCLUDED_MODELS = ["o1-mini", "o3-mini", "o1"];
// Models which do NOT stream back tool calls.
export const NON_STREAMING_TOOL_CALLING_MODELS = [
    "gemini-2.0-flash-exp",
    "gemini-1.5-flash",
    "gemini-3.5-flash",
    "gemini-3.1-flash-lite",
];
// Models which do NOT stream back text.
export const NON_STREAMING_TEXT_MODELS = [
    "o1",
    "gemini-2.0-flash-thinking-exp-01-21",
    "gemini-3.5-flash",
    "gemini-3.1-flash-lite",
];
// Models which preform CoT before generating a final response.
export const THINKING_MODELS = [
    "accounts/fireworks/models/deepseek-r1",
    "groq/deepseek-r1-distill-llama-70b",
    "gpt-5.6-sol",
    "gpt-5.6-terra",
    "gpt-5.6-luna",
    "gemini-3.5-flash",
    "gemini-3.1-flash-lite",
];
export const ALL_MODELS = [
    ...OPENAI_MODELS,
    ...ANTHROPIC_MODELS,
    ...FIREWORKS_MODELS,
    ...GEMINI_MODELS,
    ...AZURE_MODELS,
    ...OLLAMA_MODELS,
    ...GROQ_MODELS,
    ...AWS_BEDROCK_MODELS,
];
export const DEFAULT_MODEL_NAME = GEMINI_MODELS[5].name;
export const DEFAULT_MODEL_CONFIG = {
    ...GEMINI_MODELS[5].config,
    temperatureRange: { ...GEMINI_MODELS[5].config.temperatureRange },
    maxTokens: { ...GEMINI_MODELS[5].config.maxTokens },
};
