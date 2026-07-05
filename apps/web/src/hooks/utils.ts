import { Client } from "@langchain/langgraph-sdk";

function getDefaultApiUrl() {
  const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL;
  if (configuredApiUrl) {
    return configuredApiUrl;
  }

  const origin = globalThis.location?.origin;
  if (origin) {
    return new URL("/api", origin).toString();
  }

  return "http://localhost:3000/api";
}

export const createClient = () => {
  const apiUrl = getDefaultApiUrl();
  return new Client({
    apiUrl,
  });
};
