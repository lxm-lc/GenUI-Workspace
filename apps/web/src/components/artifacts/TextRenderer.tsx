import {
  Dispatch, SetStateAction, useEffect,
  // useLayoutEffect,
  useRef, useState
} from "react";
import { ArtifactMarkdownV3 } from "@opencanvas/shared/types";
import "@blocknote/core/fonts/inter.css";
import {
  createReactBlockSpec,
  getDefaultReactSlashMenuItems,
  SuggestionMenuController,
  useCreateBlockNote,
} from "@blocknote/react";
import { BlockNoteView } from "@blocknote/shadcn";
import "@blocknote/shadcn/style.css";
import { isArtifactMarkdownContent } from "@opencanvas/shared/utils/artifacts";
import { CopyText } from "./components/CopyText";
import { getArtifactContent } from "@opencanvas/shared/utils/artifacts";
import { useGraphContext } from "@/contexts/GraphContext";
import React from "react";
import { TooltipIconButton } from "../ui/assistant-ui/tooltip-icon-button";
import { Eye, EyeOff } from "lucide-react";
import { motion } from "framer-motion";
import { Textarea } from "../ui/textarea";
import { cn } from "@/lib/utils";
import { BlockNoteSchema, defaultBlockSpecs } from "@blocknote/core";

// function DangerouslySetHtmlContent({
//   html = "",
//   dangerouslySetInnerHTML = "",
//   allowRerender = false,
//   ...rest
// }) {
//   // We remove 'dangerouslySetInnerHTML' from props passed to the div
//   const divRef = useRef(null)
//   const isFirstRender = useRef(true)

//   useEffect(() => {
//     if (!html || !divRef.current) return
//     if (!isFirstRender.current) return
//     isFirstRender.current = Boolean(allowRerender)

//     const slotHtml = document.createRange().createContextualFragment(html) // Create a 'tiny' document and parse the html string
//       ; (divRef.current as any).innerHTML = '' // Clear the container
//       ; (divRef.current as any).appendChild(slotHtml) // Append the new content
//   }, [html, divRef])

//   return React.createElement('div', { ...rest, ref: divRef })
// }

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
          {/* <DangerouslySetHtmlContent html={props.block.props.contentCode} /> */}
          <iframe srcDoc={props.block.props.contentCode} className="w-full h-full"
            sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-modals"
            key={props.block.props.contentCode}
          />
        </div>
      );
    },
    parse(el) {
      console.log(el)

      // <ExtCode><Content /></ExtCode>
      if (el.tagName === 'PRE') {
        const code = el.childNodes[0] as HTMLElement | undefined
        if (code?.nodeType === 1 && code.tagName === 'CODE') {
          // const [, contentCode] = /<Content>([\S\s\n]*)<\/Content>/m.exec(code.innerText) || []
          const contentCode = code.innerText
          console.log(code.innerText, contentCode)
          if (contentCode) {
            return {
              contentCode
            }
          } else {
            return {
              contentCode: "Loading"
            }
          }
        }
      }

      return undefined
    },
    toExternalHTML(props) {
      return <pre><code data-language="ExtCode">
        {
          `<Content>${props.block.props.contentCode}</Content>`
        }
      </code></pre>
    }
  }
);

const schema = BlockNoteSchema.create({
  blockSpecs: {
    // enable the default blocks if desired
    ...defaultBlockSpecs,

    // Add your own custom blocks:
    extcode: ExtCode,
  },
})

const HTML_CODE_FENCE_REGEX = /```(?:html)?\s*([\s\S]*?)\s*```/i;

function extractHtmlPreviewSource(content: string): string | undefined {
  if (!content) {
    return undefined;
  }

  const trimmed = content.trim();
  const fencedMatch = trimmed.match(HTML_CODE_FENCE_REGEX);
  if (fencedMatch?.[1]) {
    return fencedMatch[1].trim();
  }

  const rawHtmlMatch = trimmed.match(/(?:<!doctype html|<html[\s>])[\s\S]*/i);
  if (rawHtmlMatch?.[0]) {
    return rawHtmlMatch[0].trim();
  }

  return undefined;
}

const cleanText = (text: string) => {
  return text.replaceAll("\\\n", "\n");
};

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
        onClick={() => setIsRawView((p) => !p)}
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

export function TextRendererComponent(props: TextRendererProps) {
  const editor = useCreateBlockNote({ schema });
  const { graphData } = useGraphContext();
  const {
    artifact,
    isStreaming,
    updateRenderedArtifactRequired,
    firstTokenReceived,
    setArtifact,
    setSelectedBlocks,
    setUpdateRenderedArtifactRequired,
  } = graphData;

  const [rawMarkdown, setRawMarkdown] = useState("");
  const [isRawView, setIsRawView] = useState(false);
  const [manuallyUpdatingArtifact, setManuallyUpdatingArtifact] =
    useState(false);
  const currentArtifactContent = artifact
    ? getArtifactContent(artifact)
    : undefined;
  const artifactSource = currentArtifactContent
    ? isArtifactMarkdownContent(currentArtifactContent)
      ? currentArtifactContent.fullMarkdown
      : currentArtifactContent.code
    : "";
  const htmlPreviewSource = extractHtmlPreviewSource(artifactSource);
  const isHtmlPreview = Boolean(htmlPreviewSource);

  useEffect(() => {
    if (isHtmlPreview) {
      setSelectedBlocks(undefined);
      return;
    }

    const selectedText = editor.getSelectedText();
    const selection = editor.getSelection();

    if (selectedText && selection) {
      if (!artifact) {
        console.error("Artifact not found");
        return;
      }

      const currentBlockIdx = artifact.currentIndex;
      const currentContent = artifact.contents.find(
        (c) => c.index === currentBlockIdx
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
    }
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
      setRawMarkdown(htmlPreviewSource || artifactSource);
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

    try {
      const currentIndex = artifact.currentIndex;
      const currentContent = artifact.contents.find(
        (c) => c.index === currentIndex && c.type === "text"
      ) as ArtifactMarkdownV3 | undefined;
      if (!currentContent) return;

      // Blocks are not found in the artifact, so once streaming is done we should update the artifact state with the blocks
      (async () => {
        const markdownAsBlocks = await editor.tryParseMarkdownToBlocks(
          currentContent.fullMarkdown
        );
        editor.replaceBlocks(editor.document, markdownAsBlocks);
        setUpdateRenderedArtifactRequired(false);
        setManuallyUpdatingArtifact(false);
      })();
    } finally {
      setManuallyUpdatingArtifact(false);
      setUpdateRenderedArtifactRequired(false);
    }
  }, [
    artifact,
    updateRenderedArtifactRequired,
    isHtmlPreview,
    htmlPreviewSource,
    artifactSource,
    isStreaming,
    manuallyUpdatingArtifact,
    editor,
    setUpdateRenderedArtifactRequired,
  ]);

  useEffect(() => {
    if (isHtmlPreview) {
      setRawMarkdown(htmlPreviewSource || artifactSource);
      return;
    }

    if (isRawView) {
      editor.blocksToMarkdownLossy(editor.document).then(setRawMarkdown);
    } else if (!isRawView && rawMarkdown) {
      try {
        (async () => {
          setManuallyUpdatingArtifact(true);
          const markdownAsBlocks =
            await editor.tryParseMarkdownToBlocks(rawMarkdown);
          editor.replaceBlocks(editor.document, markdownAsBlocks);
          setManuallyUpdatingArtifact(false);
        })();
      } catch (_) {
        setManuallyUpdatingArtifact(false);
      }
    }
  }, [
    isRawView,
    editor,
    isHtmlPreview,
    htmlPreviewSource,
    artifactSource,
    rawMarkdown,
  ]);

  const isComposition = useRef(false);

  const onChange = async () => {
    if (isHtmlPreview) {
      return;
    }
    if (
      isStreaming ||
      manuallyUpdatingArtifact ||
      updateRenderedArtifactRequired
    )
      return;

    const fullMarkdown = await editor.blocksToMarkdownLossy(editor.document);
    setArtifact((prev) => {
      if (!prev) {
        return {
          currentIndex: 1,
          contents: [
            {
              index: 1,
              fullMarkdown: fullMarkdown,
              title: "Untitled",
              type: "text",
            },
          ],
        };
      } else {
        return {
          ...prev,
          contents: prev.contents.map((c) => {
            if (c.index === prev.currentIndex) {
              return {
                ...c,
                fullMarkdown: fullMarkdown,
              };
            }
            return c;
          }),
        };
      }
    });
  };

  const onChangeRawMarkdown = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newRawMarkdown = e.target.value;
    setRawMarkdown(newRawMarkdown);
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
      } else {
        return {
          ...prev,
          contents: prev.contents.map((c) => {
            if (c.index === prev.currentIndex) {
              return {
                ...c,
                fullMarkdown: newRawMarkdown,
              };
            }
            return c;
          }),
        };
      }
    });
  };

  return (
    <div className="w-full h-full mt-2 flex flex-col border-t-[1px] border-gray-200 overflow-y-auto py-5 relative">
      {props.isHovering && artifact && (
        <div className="absolute flex gap-2 top-2 right-4 z-10">
          <CopyText currentArtifactContent={getArtifactContent(artifact)} />
          <ViewRawText
            isRawView={isRawView}
            setIsRawView={setIsRawView}
            isHtmlPreview={isHtmlPreview}
          />
        </div>
      )}
      {isHtmlPreview && !isRawView ? (
        <div className="flex min-h-full flex-col px-[54px]">
          <div className="mb-3 flex items-center justify-between rounded-2xl border border-gray-200 bg-gray-50 px-4 py-2 text-xs text-gray-600">
            <span>HTML preview</span>
            <span>Use the eye button to inspect the source.</span>
          </div>
          <div className="h-[80vh] overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
            <iframe
              title={currentArtifactContent?.title || "Generated webpage preview"}
              srcDoc={htmlPreviewSource || ""}
              className="h-full w-full border-0 bg-white"
              sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-modals"
              key={htmlPreviewSource}
            />
          </div>
        </div>
      ) : isRawView ? (
        <Textarea
          className="whitespace-pre-wrap font-mono text-sm px-[54px] border-0 shadow-none h-[80vh] outline-none ring-0 rounded-none  focus-visible:ring-0 focus-visible:ring-offset-0"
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
                  (z) => z.group !== "Media"
                )
              }
              triggerCharacter={"/"}
            />
          </BlockNoteView>
        </>
      )}
    </div>
  );
}

export const TextRenderer = React.memo(TextRendererComponent);
