import { useState } from 'react';

const API_BASE = "http://127.0.0.1:8000";

/**
 * SSE hook for the Due Diligence RAG chat endpoint.
 * Mirrors useResearchStream.js's pattern exactly (same buffering / line-parsing
 * approach) but targets /diligence/chat/{conversationId}/message and tracks
 * "sources" (retrieved chunks) instead of "citations".
 */
export default function useRAGStream(conversationId, onDone) {
  const [streaming, setStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState("");
  const [sources, setSources] = useState([]);

  const sendMessage = async (query) => {
    if (!conversationId) return;

    setStreaming(true);
    setStreamingContent("");
    setSources([]);

    const token = localStorage.getItem("lexdocx_token");
    let currentText = "";

    try {
      const response = await fetch(
        `${API_BASE}/diligence/chat/${conversationId}/message`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`,
            "Accept": "text/event-stream"
          },
          body: JSON.stringify({ query })
        }
      );

      if (!response.ok) {
        throw new Error("Failed to send message");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop();

        for (const line of lines) {
          if (!line.trim()) continue;
          if (!line.startsWith("data: ")) continue;

          try {
            const data = JSON.parse(line.slice(6));

            if (data.type === "token") {
              currentText += data.content;
              setStreamingContent(currentText);
            } else if (data.type === "sources") {
              setSources(data.data || []);
            } else if (data.type === "done") {
              if (onDone) {
                onDone(data.message_id, currentText);
              }
              setStreaming(false);
              return;
            } else if (data.type === "error") {
              console.error("RAG SSE stream error:", data.content);
              setStreaming(false);
              return;
            }
          } catch (e) {
            console.error("Failed to parse RAG SSE line:", line, e);
          }
        }
      }
    } catch (err) {
      console.error("Error in useRAGStream:", err);
      setStreaming(false);
    }
  };

  return {
    streaming,
    streamingContent,
    setStreamingContent,
    sources,
    setSources,
    sendMessage
  };
}
