import React, {
  Dispatch,
  SetStateAction,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  ArtifactCodeV3,
  ArtifactMarkdownV3,
  HtmlWorkspaceState,
} from "@opencanvas/shared/types";
import "@blocknote/core/fonts/inter.css";
import {
  createReactBlockSpec,
  getDefaultReactSlashMenuItems,
  SuggestionMenuController,
  useCreateBlockNote,
} from "@blocknote/react";
import { BlockNoteView } from "@blocknote/shadcn";
import "@blocknote/shadcn/style.css";
import {
  getArtifactContent,
  isArtifactMarkdownContent,
} from "@opencanvas/shared/utils/artifacts";
import {
  extractHtmlPreviewSource,
  normalizeHtmlSource,
} from "@opencanvas/shared/utils/html";
import { useGraphContext } from "@/contexts/GraphContext";
import { TooltipIconButton } from "../ui/assistant-ui/tooltip-icon-button";
import { Button } from "../ui/button";
import { Check, Download, Eye, EyeOff } from "lucide-react";
import { motion } from "framer-motion";
import { Textarea } from "../ui/textarea";
import { cn } from "@/lib/utils";
import { BlockNoteSchema, defaultBlockSpecs } from "@blocknote/core";
import { useToast } from "@/hooks/use-toast";
import { CopyText } from "./components/CopyText";

export const ExtCode = createReactBlockSpec(
  {
    type: "extcode",
    propSchema: {
      contentCode: {
        default: "",
      },
    },
    content: "inline",
  },
  {
    render: (props) => {
      return (
        <div className="w-full h-[80vh] overflow-hidden">
          <iframe
            srcDoc={props.block.props.contentCode}
            className="h-full w-full"
            sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-modals"
            key={props.block.props.contentCode}
            title="External content"
          />
        </div>
      );
    },
    parse(el) {
      if (el.tagName !== "PRE") {
        return undefined;
      }

      const code = el.childNodes[0] as HTMLElement | undefined;
      if (code?.nodeType !== 1 || code.tagName !== "CODE") {
        return undefined;
      }

      const contentCode = code.innerText.trim();
      return {
        contentCode: contentCode || "Loading",
      };
    },
    toExternalHTML(props) {
      return (
        <pre>
          <code data-language="ExtCode">{`<Content>${props.block.props.contentCode}</Content>`}</code>
        </pre>
      );
    },
  }
);

const schema = BlockNoteSchema.create({
  blockSpecs: {
    ...defaultBlockSpecs,
    extcode: ExtCode,
  },
});

const EMPTY_HTML_WORKSPACE_CANDIDATES: HtmlWorkspaceState["candidates"] = [];

const cleanText = (text: string) => text.replaceAll("\\n", "\n");

function ViewRawText({
  isRawView,
  setIsRawView,
  isHtmlPreview,
}: {
  isRawView: boolean;
  setIsRawView: Dispatch<SetStateAction<boolean>>;
  isHtmlPreview: boolean;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.2 }}
    >
      <TooltipIconButton
        tooltip={`View ${isRawView ? "source" : isHtmlPreview ? "preview" : "raw"} markdown`}
        variant="outline"
        delayDuration={400}
        onClick={() => setIsRawView((prev) => !prev)}
      >
        {isRawView ? (
          <EyeOff className="w-5 h-5 text-gray-600" />
        ) : (
          <Eye className="w-5 h-5 text-gray-600" />
        )}
      </TooltipIconButton>
    </motion.div>
  );
}

export interface TextRendererProps {
  isEditing: boolean;
  isHovering: boolean;
  isInputVisible: boolean;
}

function replaceCurrentArtifactContent(
  artifact: {
    currentIndex: number;
    contents: Array<ArtifactCodeV3 | ArtifactMarkdownV3>;
  },
  nextContent: string
) {
  return {
    ...artifact,
    contents: artifact.contents.map((content) => {
      if (content.index !== artifact.currentIndex) {
        return content;
      }

      if (content.type === "code") {
        return {
          ...content,
          code: nextContent,
        };
      }

      return {
        ...content,
        fullMarkdown: nextContent,
      };
    }),
  };
}

export function TextRendererComponent(props: TextRendererProps) {
  const editor = useCreateBlockNote({ schema });
  const { toast } = useToast();
  const { graphData } = useGraphContext();
  const {
    artifact,
    htmlWorkspace,
    isStreaming,
    updateRenderedArtifactRequired,
    firstTokenReceived,
    setArtifact,
    setSelectedBlocks,
    setUpdateRenderedArtifactRequired,
    saveArtifact,
  } = graphData;

  const [rawMarkdown, setRawMarkdown] = useState("");
  const [isRawView, setIsRawView] = useState(false);
  const [previewCandidateId, setPreviewCandidateId] = useState<
    string | undefined
  >();
  const [manuallyUpdatingArtifact, setManuallyUpdatingArtifact] =
    useState(false);
  const isComposition = useRef(false);

  const currentArtifactContent = artifact
    ? getArtifactContent(artifact)
    : undefined;
  const artifactSource = currentArtifactContent
    ? isArtifactMarkdownContent(currentArtifactContent)
      ? currentArtifactContent.fullMarkdown
      : currentArtifactContent.code
    : "";
  const workspaceCandidates =
    htmlWorkspace?.candidates ?? EMPTY_HTML_WORKSPACE_CANDIDATES;
  const selectedWorkspaceCandidate = workspaceCandidates.find(
    (candidate) => candidate.id === previewCandidateId
  );
  const htmlPreviewSource = extractHtmlPreviewSource(artifactSource);
  const activeHtmlSource = normalizeHtmlSource(
    selectedWorkspaceCandidate?.content ??
      (artifactSource || workspaceCandidates[0]?.content)
  );
  const isHtmlPreview = Boolean(htmlPreviewSource || workspaceCandidates.length);

  useEffect(() => {
    if (!isHtmlPreview || !workspaceCandidates.length) {
      setPreviewCandidateId(undefined);
      return;
    }

    const currentSource = normalizeHtmlSource(artifactSource);
    const matchingCandidate = workspaceCandidates.find(
      (candidate) => normalizeHtmlSource(candidate.content) === currentSource
    );

    if (matchingCandidate) {
      setPreviewCandidateId(matchingCandidate.id);
      return;
    }

    if (!currentSource && workspaceCandidates[0]) {
      setPreviewCandidateId(workspaceCandidates[0].id);
      return;
    }

    setPreviewCandidateId(undefined);
  }, [artifactSource, isHtmlPreview, workspaceCandidates]);

  useEffect(() => {
    if (isHtmlPreview) {
      setSelectedBlocks(undefined);
      return;
    }

    const selectedText = editor.getSelectedText();
    const selection = editor.getSelection();
    if (!selectedText || !selection) {
      return;
    }

    if (!artifact) {
      console.error("Artifact not found");
      return;
    }

    const currentBlockIdx = artifact.currentIndex;
    const currentContent = artifact.contents.find(
      (content) => content.index === currentBlockIdx
    );
    if (!currentContent) {
      console.error("Current content not found");
      return;
    }
    if (!isArtifactMarkdownContent(currentContent)) {
      console.error("Current content is not markdown");
      return;
    }

    (async () => {
      const [markdownBlock, fullMarkdown] = await Promise.all([
        editor.blocksToMarkdownLossy(selection.blocks),
        editor.blocksToMarkdownLossy(editor.document),
      ]);

      setSelectedBlocks({
        fullMarkdown: cleanText(fullMarkdown),
        markdownBlock: cleanText(markdownBlock),
        selectedText: cleanText(selectedText),
      });
    })();
  }, [editor.getSelectedText(), artifact, isHtmlPreview, editor, setSelectedBlocks]);

  useEffect(() => {
    if (isHtmlPreview) {
      setSelectedBlocks(undefined);
    }

    if (!props.isInputVisible) {
      setSelectedBlocks(undefined);
    }
  }, [props.isInputVisible, isHtmlPreview, setSelectedBlocks]);

  useEffect(() => {
    if (!artifact) {
      return;
    }

    if (isHtmlPreview) {
      setRawMarkdown(activeHtmlSource);
      setUpdateRenderedArtifactRequired(false);
      setManuallyUpdatingArtifact(false);
      return;
    }

    if (
      !isStreaming &&
      !manuallyUpdatingArtifact &&
      !updateRenderedArtifactRequired
    ) {
      return;
    }

    const currentContent = artifact.contents.find(
      (content) => content.index === artifact.currentIndex && content.type === "text"
    ) as ArtifactMarkdownV3 | undefined;
    if (!currentContent) {
      return;
    }

    (async () => {
      const markdownAsBlocks = await editor.tryParseMarkdownToBlocks(
        currentContent.fullMarkdown
      );
      editor.replaceBlocks(editor.document, markdownAsBlocks);
      setUpdateRenderedArtifactRequired(false);
      setManuallyUpdatingArtifact(false);
    })();
  }, [
    artifact,
    updateRenderedArtifactRequired,
    isHtmlPreview,
    activeHtmlSource,
    isStreaming,
    manuallyUpdatingArtifact,
    editor,
    setUpdateRenderedArtifactRequired,
  ]);

  useEffect(() => {
    if (isHtmlPreview) {
      setRawMarkdown(activeHtmlSource);
      return;
    }

    if (isRawView) {
      editor.blocksToMarkdownLossy(editor.document).then(setRawMarkdown);
      return;
    }

    if (!rawMarkdown) {
      return;
    }

    (async () => {
      setManuallyUpdatingArtifact(true);
      try {
        const markdownAsBlocks =
          await editor.tryParseMarkdownToBlocks(rawMarkdown);
        editor.replaceBlocks(editor.document, markdownAsBlocks);
      } finally {
        setManuallyUpdatingArtifact(false);
      }
    })();
  }, [isRawView, editor, isHtmlPreview, activeHtmlSource, rawMarkdown]);

  const onChange = async () => {
    if (isHtmlPreview) {
      return;
    }

    if (
      isStreaming ||
      manuallyUpdatingArtifact ||
      updateRenderedArtifactRequired
    ) {
      return;
    }

    const fullMarkdown = await editor.blocksToMarkdownLossy(editor.document);
    setArtifact((prev) => {
      if (!prev) {
        return {
          currentIndex: 1,
          contents: [
            {
              index: 1,
              fullMarkdown,
              title: "Untitled",
              type: "text",
            },
          ],
        };
      }

      return replaceCurrentArtifactContent(prev, fullMarkdown);
    });
  };

  const onChangeRawMarkdown = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newRawMarkdown = e.target.value;
    setRawMarkdown(newRawMarkdown);

    if (isHtmlPreview) {
      setPreviewCandidateId(undefined);
    }

    setArtifact((prev) => {
      if (!prev) {
        return {
          currentIndex: 1,
          contents: [
            {
              index: 1,
              fullMarkdown: newRawMarkdown,
              title: "Untitled",
              type: "text",
            },
          ],
        };
      }

      return replaceCurrentArtifactContent(prev, newRawMarkdown);
    });
  };

  const commitWorkspaceCandidate = async () => {
    if (!artifact || !selectedWorkspaceCandidate) {
      return;
    }

    const selectedSource = normalizeHtmlSource(
      selectedWorkspaceCandidate.content
    );
    if (!selectedSource) {
      return;
    }

    const currentContent = getArtifactContent(artifact);
    const currentSource = normalizeHtmlSource(
      isArtifactMarkdownContent(currentContent)
        ? currentContent.fullMarkdown
        : currentContent.code
    );

    if (currentSource === selectedSource) {
      setPreviewCandidateId(selectedWorkspaceCandidate.id);
      return;
    }

    const nextIndex = artifact.contents.length + 1;
    const nextArtifactContent =
      currentContent.type === "code"
        ? ({
            ...currentContent,
            index: nextIndex,
            code: selectedSource,
          } as ArtifactCodeV3)
        : ({
            ...currentContent,
            index: nextIndex,
            fullMarkdown: selectedSource,
          } as ArtifactMarkdownV3);

    const nextArtifact = {
      ...artifact,
      currentIndex: nextIndex,
      contents: [...artifact.contents, nextArtifactContent],
    };

    setArtifact(nextArtifact);
    setPreviewCandidateId(selectedWorkspaceCandidate.id);

    const saved = await saveArtifact(nextArtifact);
    if (!saved) {
      toast({
        title: "Save failed",
        description: "We could not save the selected HTML preview right now.",
        variant: "destructive",
        duration: 5000,
      });
    }
  };

  const downloadPreviewHtml = () => {
    const source = isHtmlPreview
      ? isRawView
        ? normalizeHtmlSource(rawMarkdown)
        : activeHtmlSource
      : "";

    if (!source) {
      return;
    }

    const title = currentArtifactContent?.title?.trim() || "generated-html";
    const fileName = `${title
      .replace(/[^a-z0-9-_]+/gi, "-")
      .replace(/^-+|-+$/g, "") || "generated-html"}.html`;

    const blob = new Blob([source], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.rel = "noopener";
    link.click();
    URL.revokeObjectURL(url);
  };

  const currentPreviewSource = isHtmlPreview
    ? isRawView
      ? normalizeHtmlSource(rawMarkdown)
      : activeHtmlSource
    : "";
  const currentArtifactPreviewSource = normalizeHtmlSource(artifactSource);
  const isPreviewCommitted =
    Boolean(currentPreviewSource) &&
    currentArtifactPreviewSource === currentPreviewSource;
  const selectedWorkspaceCandidateIndex = workspaceCandidates.findIndex(
    (candidate) => candidate.id === previewCandidateId
  );

  return (
    <div className="w-full h-full mt-2 flex flex-col border-t-[1px] border-gray-200 overflow-y-auto py-5 relative">
      {props.isHovering && artifact && (
        <div className="absolute flex gap-2 top-2 right-4 z-10">
          <CopyText
            currentArtifactContent={getArtifactContent(artifact)}
            text={isHtmlPreview ? currentPreviewSource : undefined}
          />
          <ViewRawText
            isRawView={isRawView}
            setIsRawView={setIsRawView}
            isHtmlPreview={isHtmlPreview}
          />
        </div>
      )}
      {isHtmlPreview ? (
        <div className="flex min-h-full flex-col px-[54px] gap-4">
          <div className="rounded-3xl border border-slate-200 bg-white/90 p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant={previewCandidateId === undefined ? "default" : "outline"}
                  size="sm"
                  className="h-auto flex-col items-start gap-0.5 px-3 py-2"
                  onClick={() => setPreviewCandidateId(undefined)}
                >
                  <span className="text-xs font-semibold">Current workspace</span>
                  <span className="text-[11px] opacity-70">
                    {isPreviewCommitted ? "Saved" : "Selectable"}
                  </span>
                </Button>
                {workspaceCandidates.map((candidate, index) => {
                  const isActive = previewCandidateId === candidate.id;
                  return (
                    <Button
                      key={candidate.id}
                      variant={isActive ? "default" : "outline"}
                      size="sm"
                      className="h-auto min-w-[140px] flex-col items-start gap-0.5 px-3 py-2"
                      onClick={() => setPreviewCandidateId(candidate.id)}
                    >
                      <span className="text-xs font-semibold">
                        Candidate {index + 1}
                      </span>
                      <span className="text-[11px] opacity-70">
                        Score {candidate.score} | Iteration {candidate.iteration}
                      </span>
                    </Button>
                  );
                })}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={downloadPreviewHtml}
                >
                  <Download className="h-4 w-4" />
                  Download current HTML
                </Button>
                <Button
                  size="sm"
                  className="gap-2"
                  onClick={commitWorkspaceCandidate}
                  disabled={
                    isStreaming ||
                    isPreviewCommitted ||
                    !selectedWorkspaceCandidate
                  }
                >
                  <Check className="h-4 w-4" />
                  {isPreviewCommitted ? "Selected" : "Select preview"}
                </Button>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>
                Preview source:
                {previewCandidateId && selectedWorkspaceCandidateIndex >= 0
                  ? ` Candidate ${selectedWorkspaceCandidateIndex + 1}`
                  : " Current workspace"}
              </span>
              {selectedWorkspaceCandidate && (
                <span>Current score: {selectedWorkspaceCandidate.score}</span>
              )}
              <span>Candidate count: {workspaceCandidates.length}</span>
            </div>
          </div>
          {!isRawView ? (
            <div className="h-[80vh] overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
              <iframe
                title={
                  currentArtifactContent?.title || "Generated webpage preview"
                }
                srcDoc={currentPreviewSource || ""}
                className="h-full w-full border-0 bg-white"
                sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-modals"
                key={currentPreviewSource}
              />
            </div>
          ) : (
            <Textarea
              className="whitespace-pre-wrap font-mono text-sm px-[54px] border-0 shadow-none h-[80vh] outline-none ring-0 rounded-none focus-visible:ring-0 focus-visible:ring-offset-0"
              value={rawMarkdown}
              onChange={onChangeRawMarkdown}
            />
          )}
        </div>
      ) : isRawView ? (
        <Textarea
          className="whitespace-pre-wrap font-mono text-sm px-[54px] border-0 shadow-none h-[80vh] outline-none ring-0 rounded-none focus-visible:ring-0 focus-visible:ring-offset-0"
          value={rawMarkdown}
          onChange={onChangeRawMarkdown}
        />
      ) : (
        <>
          <style jsx global>{`
            .pulse-text .bn-block-group {
              animation: pulse 1.5s cubic-bezier(0.4, 0, 0.6, 1) infinite;
            }

            @keyframes pulse {
              0%,
              100% {
                opacity: 1;
              }
              50% {
                opacity: 0.3;
              }
            }
          `}</style>
          <BlockNoteView
            theme="light"
            formattingToolbar={false}
            slashMenu={false}
            onCompositionStartCapture={() => (isComposition.current = true)}
            onCompositionEndCapture={() => (isComposition.current = false)}
            onChange={onChange}
            editable={
              !isStreaming || props.isEditing || !manuallyUpdatingArtifact
            }
            editor={editor}
            className={cn(
              isStreaming && !firstTokenReceived ? "pulse-text" : "",
              "custom-blocknote-theme"
            )}
          >
            <SuggestionMenuController
              getItems={async () =>
                getDefaultReactSlashMenuItems(editor).filter(
                  (item) => item.group !== "Media"
                )
              }
              triggerCharacter="/"
            />
          </BlockNoteView>
        </>
      )}
    </div>
  );
}

export const TextRenderer = React.memo(TextRendererComponent);
