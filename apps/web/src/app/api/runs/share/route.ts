import { NextRequest, NextResponse } from "next/server";
import { Client } from "langsmith";

const MAX_RETRIES = 5;
const RETRY_DELAY = 5000; // 5 seconds

function isNonRetryableShareRunError(error: unknown): boolean {
  return (
    error instanceof Error &&
    /invalid response from server/i.test(error.message)
  );
}

async function shareRunWithRetry(
  lsClient: Client,
  runId: string
): Promise<string> {
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await lsClient.shareRun(runId);
    } catch (error) {
      if (attempt === MAX_RETRIES || isNonRetryableShareRunError(error)) {
        throw error;
      }
      console.warn(
        `Attempt ${attempt} failed. Retrying in ${RETRY_DELAY / 1000} seconds...`
      );
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY));
    }
  }
  throw new Error("Max retries reached"); // This line should never be reached due to the throw in the loop
}

export async function POST(req: NextRequest) {
  const { runId } = await req.json();

  if (!runId) {
    return new NextResponse(
      JSON.stringify({
        error: "`runId` is required to share run.",
      }),
      {
        status: 400,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  if (!process.env.LANGCHAIN_API_KEY) {
    return new NextResponse(
      JSON.stringify({
        sharedRunURL: null,
        warning: "LANGCHAIN_API_KEY is not configured; skipping run share.",
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  const lsClient = new Client({
    apiKey: process.env.LANGCHAIN_API_KEY,
  });

  try {
    const sharedRunURL = await shareRunWithRetry(lsClient, runId);

    return new NextResponse(JSON.stringify({ sharedRunURL }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    if (isNonRetryableShareRunError(error)) {
      console.warn(
        `Skipping LangSmith run share for ${runId}: ${error instanceof Error ? error.message : String(error)}`
      );
    } else {
      console.error(
        `Failed to share run with id ${runId} after ${MAX_RETRIES} attempts:\n`,
        error
      );
    }
    return new NextResponse(
      JSON.stringify({ sharedRunURL: null, warning: "Failed to share run after multiple attempts." }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }
    );
  }
}
