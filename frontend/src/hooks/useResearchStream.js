import { useState } from 'react';

const API_BASE = "http://localhost:8000";

export default function useResearchStream(sessionId, onDone) {
  const [streaming, setStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState("");
  const [citations, setCitations] = useState([]);

  const sendMessage = async (query, messageType, documentId) => {
    setStreaming(true);
    setStreamingContent("");
    setCitations([]);
    
    const token = localStorage.getItem("lexdocx_token");
    let currentText = "";
    
    try {
      const response = await fetch(
        `${API_BASE}/research/sessions/${sessionId}/message`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`,
            "Accept": "text/event-stream"
          },
          body: JSON.stringify({
            query,
            message_type: messageType,
            document_id: documentId || undefined
          })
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
            } else if (data.type === "citations") {
              const incoming = data.data || [];
              setCitations(prev => {
                const combined = [...prev, ...incoming];
                const seen = new Set();
                const deduped = [];
                for (const item of combined) {
                  const key = typeof item === 'string' ? item : (item.text || item.citation || "");
                  if (key && !seen.has(key)) {
                    seen.add(key);
                    deduped.push(typeof item === 'string' ? { text: item, verified: false } : item);
                  }
                }
                return deduped;
              });
            } else if (data.type === "done") {
              if (onDone) {
                onDone(data.message_id, currentText);
              }
              setStreaming(false);
              return;
            } else if (data.type === "error") {
              console.error("SSE stream error:", data.content);
              setStreaming(false);
              return;
            }
          } catch (e) {
            console.error("Failed to parse SSE line:", line, e);
          }
        }
      }
    } catch (err) {
      console.error("Error in useResearchStream:", err);
      setStreaming(false);
    }
  };

  return {
    streaming,
    streamingContent,
    setStreamingContent,
    citations,
    setCitations,
    sendMessage
  };
}
