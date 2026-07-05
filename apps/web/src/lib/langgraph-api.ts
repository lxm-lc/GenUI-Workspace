import fs from "node:fs/promises";
import path from "node:path";

const DEFAULT_LANGGRAPH_API_URL = "http://localhost:54367";
const LANGGRAPH_STATE_FILE_CANDIDATES = [
  path.resolve(process.cwd(), ".langgraph_api", "langgraph-dev.json"),
  path.resolve(process.cwd(), "..", ".langgraph_api", "langgraph-dev.json"),
  path.resolve(process.cwd(), "..", "..", ".langgraph_api", "langgraph-dev.json"),
];

type LangGraphDevState = {
  url?: string;
};

async function readLangGraphStateFile(): Promise<LangGraphDevState | null> {
  for (const candidate of LANGGRAPH_STATE_FILE_CANDIDATES) {
    try {
      const raw = await fs.readFile(candidate, "utf8");
      return JSON.parse(raw) as LangGraphDevState;
    } catch {
      // Try the next candidate.
    }
  }
  return null;
}

export async function getLangGraphApiUrl(): Promise<string> {
  if (process.env.LANGGRAPH_API_URL) {
    return process.env.LANGGRAPH_API_URL;
  }

  const state = await readLangGraphStateFile();
  return state?.url ?? DEFAULT_LANGGRAPH_API_URL;
}
