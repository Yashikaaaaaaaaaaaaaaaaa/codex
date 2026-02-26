/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { 
  Plus, 
  Search, 
  Globe, 
  PlusCircle, 
  ArrowRight, 
  FileText, 
  MoreVertical, 
  PanelLeft,
  Loader2,
  Trash2,
  User,
  Bot,
  StickyNote,
  HelpCircle,
  Network
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { GoogleGenAI } from "@google/genai";
import * as pdfjsLib from 'pdfjs-dist';
import mermaid from 'mermaid';

mermaid.initialize({
  startOnLoad: true,
  theme: 'neutral',
  securityLevel: 'loose',
});

function Mermaid({ chart }: { chart: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (ref.current && chart) {
      ref.current.removeAttribute('data-processed');
      mermaid.contentLoaded();
    }
  }, [chart]);

  return (
    <div className="mermaid bg-white p-4 rounded-xl border border-[#e1e5ea] my-4 overflow-x-auto" ref={ref}>
      {chart}
    </div>
  );
}

// Use Vite's worker URL import for the PDF.js worker
import pdfWorker from 'pdfjs-dist/build/pdf.worker.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

interface Source {
  id: string;
  name: string;
  content: string;
  type: 'pdf' | 'text';
  highlights?: Highlight[];
}

interface Highlight {
  id: string;
  text: string;
  color: string;
  startIndex: number;
  endIndex: number;
}

interface QuizQuestion {
  question: string;
  options: string[];
  correctAnswerIndex: number;
  explanation: string;
}

interface Message {
  role: 'user' | 'model';
  text: string;
  quiz?: QuizQuestion[];
  selectedAnswers?: number[]; // Index maps to quiz question index
  diagram?: string; // Mermaid.js code
}

const HIGHLIGHT_COLORS = [
  { name: 'Yellow', value: '#fef08a' },
  { name: 'Green', value: '#bbf7d0' },
  { name: 'Blue', value: '#bfdbfe' },
  { name: 'Pink', value: '#fbcfe8' },
  { name: 'Orange', value: '#fed7aa' },
];

export default function App() {
  const [sources, setSources] = useState<Source[]>([]);
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [activeHighlightColor, setActiveHighlightColor] = useState(HIGHLIGHT_COLORS[0].value);
  const [isUploading, setIsUploading] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    { role: 'model', text: 'Hi! You can ask any query from your text.' }
  ]);
  const [inputValue, setInputValue] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [lastSelectedText, setLastSelectedText] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const selectedSource = sources.find(s => s.id === selectedSourceId);

  // Auto-scroll to bottom of chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleAddSourcesClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    setIsUploading(true);
    const newSources: Source[] = [];

    for (const file of Array.from(files) as File[]) {
      try {
        let content = '';
        if (file.type === 'application/pdf') {
          const arrayBuffer = await file.arrayBuffer();
          const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
          let fullText = '';
          for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const textContent = await page.getTextContent();
            const pageText = textContent.items.map((item: any) => item.str).join(' ');
            fullText += pageText + '\n';
          }
          content = fullText;
        } else if (file.type === 'text/plain') {
          content = await file.text();
        } else {
          alert(`Unsupported file type: ${file.type}. Please upload PDF or text files.`);
          continue;
        }

        newSources.push({
          id: Math.random().toString(36).substring(7),
          name: file.name,
          content,
          type: file.type === 'application/pdf' ? 'pdf' : 'text',
          highlights: []
        });
      } catch (error) {
        console.error('Error parsing file:', error);
        alert(`Failed to parse ${file.name}`);
      }
    }

    setSources(prev => [...prev, ...newSources]);
    setIsUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeSource = (id: string) => {
    setSources(prev => prev.filter(s => s.id !== id));
    if (selectedSourceId === id) setSelectedSourceId(null);
  };

  const handleTextSelection = () => {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || !selectedSourceId) return;

    const range = selection.getRangeAt(0);
    const selectedText = selection.toString().trim();

    if (selectedText.length === 0) return;

    setLastSelectedText(selectedText);

    const container = document.getElementById('source-preview-content');
    if (!container || !container.contains(range.commonAncestorContainer)) return;

    const newHighlight: Highlight = {
      id: Math.random().toString(36).substring(7),
      text: selectedText,
      color: activeHighlightColor,
      startIndex: -1,
      endIndex: -1
    };

    setSources(prev => prev.map(s => {
      if (s.id === selectedSourceId) {
        return { ...s, highlights: [...(s.highlights || []), newHighlight] };
      }
      return s;
    }));

    selection.removeAllRanges();
  };

  const renderHighlightedText = (content: string, highlights: Highlight[] = []) => {
    if (highlights.length === 0) return content;

    let segments: { text: string, color?: string }[] = [{ text: content }];

    highlights.forEach(h => {
      const newSegments: typeof segments = [];
      segments.forEach(seg => {
        if (seg.color) {
          newSegments.push(seg);
          return;
        }

        const parts = seg.text.split(h.text);
        if (parts.length > 1) {
          parts.forEach((part, i) => {
            if (part) newSegments.push({ text: part });
            if (i < parts.length - 1) newSegments.push({ text: h.text, color: h.color });
          });
        } else {
          newSegments.push(seg);
        }
      });
      segments = newSegments;
    });

    return segments.map((seg, i) => (
      <span key={i} style={{ backgroundColor: seg.color }}>
        {seg.text}
      </span>
    ));
  };

  const handleSendMessage = async (customPrompt?: string, mode: 'chat' | 'quiz' | 'diagram' = 'chat') => {
    const messageToSend = customPrompt || inputValue.trim();
    if (!messageToSend && !customPrompt) return;
    if (isGenerating) return;

    if (!customPrompt) {
      setMessages(prev => [...prev, { role: 'user', text: messageToSend }]);
      setInputValue('');
    }
    
    setIsGenerating(true);

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      
      const context = sources.map(s => `Source: ${s.name}\nContent: ${s.content}`).join('\n\n---\n\n');
      const highlightsContext = sources
        .filter(s => s.highlights && s.highlights.length > 0)
        .map(s => `Highlights from ${s.name}:\n${s.highlights?.map(h => `- ${h.text}`).join('\n')}`)
        .join('\n\n');

      const systemInstruction = `
        You are an encouraging and insightful teacher. Your primary goal is to help students understand the provided sources by providing accurate, reliable answers based EXCLUSIVELY on them.
        
        TONE & STYLE:
        - Adopt a "Teacher Tone": Be encouraging, clear, and insightful. 
        - Avoid overly formal phrases like "According to the provided document...". Instead, use natural, teaching-oriented transitions like "This is important because...", "Looking at the text, we can see...", or "The key takeaway here is...".
        - Explain the significance of the information found in the sources to help the student learn.
        
        STRICT RULES:
        1. ONLY use the information provided in the "SOURCES" section below.
        2. DO NOT use any external knowledge or information not present in the sources.
        3. If the answer cannot be found in the sources, explicitly state: "I'm sorry, but the provided sources do not contain information to answer that question."
        4. When answering, mention the source name naturally (e.g., "In [Source Name], it's mentioned that...").
        5. If there are conflicting pieces of information across sources, point them out.
        6. If no sources are provided, remind the user to upload a document first.
        
        SOURCES:
        ${context || "No sources have been uploaded yet. Please ask the user to upload a PDF or text file."}

        USER HIGHLIGHTS:
        ${highlightsContext || "No specific highlights yet."}
      `;

      const response = await ai.models.generateContent({
        model: "gemini-3.1-pro-preview",
        contents: [
          ...messages.map(m => ({ role: m.role, parts: [{ text: m.text }] })),
          { role: 'user', parts: [{ text: messageToSend }] }
        ],
        config: {
          systemInstruction,
          ...(mode === 'quiz' ? {
            responseMimeType: "application/json",
            responseSchema: {
              type: "ARRAY",
              items: {
                type: "OBJECT",
                properties: {
                  question: { type: "STRING" },
                  options: { type: "ARRAY", items: { type: "STRING" } },
                  correctAnswerIndex: { type: "INTEGER" },
                  explanation: { type: "STRING" }
                },
                required: ["question", "options", "correctAnswerIndex", "explanation"]
              }
            }
          } : mode === 'diagram' ? {
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: {
                explanation: { type: "STRING" },
                mermaidCode: { type: "STRING" }
              },
              required: ["explanation", "mermaidCode"]
            }
          } : {})
        },
      });

      if (mode === 'quiz') {
        try {
          const quizData = JSON.parse(response.text || '[]');
          setMessages(prev => [...prev, { 
            role: 'model', 
            text: "I've prepared a short quiz based on your highlights. Let's see how well you understand the material!", 
            quiz: quizData,
            selectedAnswers: new Array(quizData.length).fill(-1)
          }]);
        } catch (e) {
          console.error("Failed to parse quiz JSON", e);
          setMessages(prev => [...prev, { role: 'model', text: "I tried to create a quiz but something went wrong. Let me try answering your questions instead." }]);
        }
      } else if (mode === 'diagram') {
        try {
          const diagramData = JSON.parse(response.text || '{}');
          setMessages(prev => [...prev, { 
            role: 'model', 
            text: diagramData.explanation || "Here is a visualization of the concept you highlighted.", 
            diagram: diagramData.mermaidCode
          }]);
        } catch (e) {
          console.error("Failed to parse diagram JSON", e);
          setMessages(prev => [...prev, { role: 'model', text: "I tried to create a visualization but something went wrong. Let me explain it in text instead." }]);
        }
      } else {
        const aiText = response.text || "I'm sorry, I couldn't generate a response.";
        setMessages(prev => [...prev, { role: 'model', text: aiText }]);
      }
    } catch (error) {
      console.error('Gemini error:', error);
      setMessages(prev => [...prev, { role: 'model', text: "Error: Failed to connect to the AI model. Please check your API key or connection." }]);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCheckUnderstanding = () => {
    const highlights = sources.flatMap(s => s.highlights || []);
    if (highlights.length === 0) {
      alert("Please highlight some text in your sources first so I can test your understanding!");
      return;
    }

    const prompt = "Generate a quiz with 3 multiple-choice questions based on the text I have highlighted. Each question must have exactly 4 options.";
    setMessages(prev => [...prev, { role: 'user', text: "Check my understanding" }]);
    handleSendMessage(prompt, 'quiz');
  };

  const handleVisualizeConcept = () => {
    if (!lastSelectedText && (!selectedSource || !selectedSource.highlights || selectedSource.highlights.length === 0)) {
      alert("Please highlight or select some text first!");
      return;
    }

    const textToQuery = lastSelectedText || (selectedSource?.highlights?.[selectedSource.highlights.length - 1]?.text);
    const prompt = `Based on this specific section: "${textToQuery}", please generate a clean, labeled, academic diagram using Mermaid.js code. 
    Choose the most appropriate diagram type (Flowchart, Sequence Diagram, Class Diagram, State Diagram, Entity Relationship Diagram, User Journey, Gantt, Pie Chart, Quadrant Chart, Requirement Diagram, C4 Diagram, Mindmap, Timeline, or Block Diagram).
    
    Examples of what I might need:
    - ANN layers diagram (if it's about neural networks)
    - Flowchart (if it's a process)
    - Architecture block diagram (if it's a system)
    - Process pipeline (if it's a sequence of steps)
    
    Return a JSON object with "explanation" and "mermaidCode".`;
    
    setMessages(prev => [...prev, { role: 'user', text: `Visualize this concept: "${textToQuery?.substring(0, 50)}..."` }]);
    handleSendMessage(prompt, 'diagram');
  };

  const handleSelectQuizOption = (messageIndex: number, questionIndex: number, optionIndex: number) => {
    setMessages(prev => prev.map((msg, i) => {
      if (i === messageIndex && msg.selectedAnswers) {
        const newAnswers = [...msg.selectedAnswers];
        newAnswers[questionIndex] = optionIndex;
        return { ...msg, selectedAnswers: newAnswers };
      }
      return msg;
    }));
  };

  const handleAskMeAQuestion = () => {
    if (!lastSelectedText && (!selectedSource || !selectedSource.highlights || selectedSource.highlights.length === 0)) {
      alert("Please highlight or select some text first!");
      return;
    }

    const textToQuery = lastSelectedText || (selectedSource?.highlights?.[selectedSource.highlights.length - 1]?.text);
    const prompt = `Based on this specific section: "${textToQuery}", please generate:
    1. A Conceptual question
    2. An Exam-style question
    3. A Trick question (optional)
    
    Make sure these are challenging and help me think deeply about the material.`;
    
    setMessages(prev => [...prev, { role: 'user', text: `Ask me a question about: "${textToQuery?.substring(0, 50)}..."` }]);
    handleSendMessage(prompt);
  };

  return (
    <div className="flex flex-col h-screen bg-[#f0f4f8] text-[#1f1f1f] font-sans">
      <input 
        type="file" 
        ref={fileInputRef} 
        onChange={handleFileUpload} 
        multiple 
        accept=".pdf,.txt" 
        className="hidden" 
      />

      {/* Main Content */}
      <main className="flex flex-1 gap-3 p-3 overflow-hidden">
        
        {/* Left Column: Sources */}
        <section className="w-[260px] flex flex-col bg-white rounded-3xl overflow-hidden border border-[#e1e5ea] shrink-0">
          <div className="p-4 flex items-center justify-between">
            <h2 className="text-lg font-medium">Sources</h2>
            <button className="p-1.5 rounded-md hover:bg-[#f0f4f8] text-[#444746]">
              <PanelLeft size={20} />
            </button>
          </div>

          <div className="px-4 pb-4 flex flex-col gap-4">
            <button 
              onClick={handleAddSourcesClick}
              disabled={isUploading}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-full border border-[#c4c7c5] hover:bg-[#f8f9fa] transition-colors text-sm font-medium disabled:opacity-50"
            >
              {isUploading ? <Loader2 size={18} className="animate-spin" /> : <Plus size={18} />}
              Add sources
            </button>

            <div className="relative group">
              <div className="flex items-center gap-2 p-3 rounded-2xl bg-[#f0f4f8] border border-transparent focus-within:border-[#0b57d0] focus-within:bg-white transition-all">
                <Search size={18} className="text-[#444746]" />
                <input 
                  type="text" 
                  placeholder="Search sources" 
                  className="bg-transparent border-none outline-none text-sm w-full placeholder:text-[#444746]"
                />
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-4 pb-4">
            {sources.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-[#444746] p-4">
                <FileText size={40} className="mb-4 opacity-40" />
                <p className="text-xs font-medium mb-1">No sources yet</p>
                <p className="text-[10px] leading-relaxed opacity-70">
                  Upload PDFs or text files to get started.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {sources.map(source => (
                  <div 
                    key={source.id} 
                    onClick={() => setSelectedSourceId(source.id)}
                    className={`flex items-center gap-3 p-3 rounded-xl cursor-pointer group transition-colors ${
                      selectedSourceId === source.id ? 'bg-[#e1e5ea]' : 'bg-[#f0f4f8] hover:bg-[#e1e5ea]'
                    }`}
                  >
                    <div className="p-2 bg-white rounded-lg text-[#0b57d0] shrink-0">
                      <FileText size={16} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium truncate">{source.name}</p>
                      <p className="text-[10px] text-[#444746] uppercase">{source.type}</p>
                    </div>
                    <button 
                      onClick={(e) => {
                        e.stopPropagation();
                        removeSource(source.id);
                      }}
                      className="p-1.5 rounded-md hover:bg-red-100 text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Middle Column: Preview */}
        <section className="flex-1 flex flex-col bg-white rounded-3xl overflow-hidden border border-[#e1e5ea]">
          <div className="p-4 flex items-center justify-between border-b border-[#e1e5ea]">
            <h2 className="text-lg font-medium">Preview</h2>
            {selectedSource && (
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 bg-[#f0f4f8] p-1 rounded-full border border-[#e1e5ea]">
                  {HIGHLIGHT_COLORS.map(color => (
                    <button
                      key={color.value}
                      onClick={() => setActiveHighlightColor(color.value)}
                      className={`w-5 h-5 rounded-full border-2 transition-transform hover:scale-110 ${activeHighlightColor === color.value ? 'border-[#0b57d0] scale-110' : 'border-transparent'}`}
                      style={{ backgroundColor: color.value }}
                      title={color.name}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto bg-[#f8f9fa]">
            {!selectedSource ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-8">
                <div className="w-16 h-16 bg-[#f0f4f8] rounded-full flex items-center justify-center mb-4">
                  <FileText size={32} className="text-[#444746] opacity-40" />
                </div>
                <h3 className="text-xl font-medium text-[#1f1f1f] mb-2">Select a source to preview</h3>
                <p className="text-sm text-[#444746] max-w-xs">
                  Choose a file from the left panel to view its content and add highlights.
                </p>
              </div>
            ) : (
              <div className="h-full flex flex-col p-6">
                <div className="max-w-3xl mx-auto w-full bg-white shadow-sm rounded-xl border border-[#e1e5ea] flex flex-col h-full overflow-hidden">
                  <div className="p-3 border-b border-[#e1e5ea] bg-[#f0f4f8] flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <FileText size={16} className="text-[#0b57d0]" />
                      <span className="text-xs font-medium truncate max-w-[200px]">{selectedSource.name}</span>
                    </div>
                    <button 
                      onClick={() => {
                        setSources(prev => prev.map(s => s.id === selectedSourceId ? { ...s, highlights: [] } : s));
                      }}
                      className="text-[10px] text-red-500 hover:underline font-medium"
                    >
                      Clear highlights
                    </button>
                  </div>
                  <div 
                    id="source-preview-content"
                    onMouseUp={handleTextSelection}
                    className="flex-1 p-6 overflow-y-auto text-base leading-relaxed text-[#1f1f1f] whitespace-pre-wrap font-serif select-text"
                  >
                    {renderHighlightedText(selectedSource.content, selectedSource.highlights)}
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right Column: Chat */}
        <section className="w-[420px] flex flex-col bg-white rounded-3xl overflow-hidden border border-[#e1e5ea] shrink-0">
          <div className="p-4 flex flex-col gap-1 border-b border-[#e1e5ea]">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-medium">Ask Your Teacher / Student Queries</h2>
              <div className="flex items-center gap-1">
                <button 
                  onClick={() => setMessages([{ role: 'model', text: 'Hi! You can ask any query from your text.' }])}
                  className="p-1.5 rounded-md hover:bg-red-50 text-red-500 transition-colors"
                  title="Clear chat"
                >
                  <Trash2 size={18} />
                </button>
                <button className="p-1.5 rounded-md hover:bg-[#f0f4f8] text-[#444746]">
                  <MoreVertical size={20} />
                </button>
              </div>
            </div>
            <p className="text-[11px] text-[#0b57d0] font-medium bg-[#e8f0fe] px-2 py-1 rounded-md w-fit">
              “Ask me a question from this section”
            </p>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <div className="max-w-full w-full space-y-6">
              {messages.map((msg, i) => (
                <div key={i} className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  {msg.role === 'model' && (
                    <div className="w-7 h-7 rounded-full bg-[#6b4fa0] flex items-center justify-center text-white shrink-0">
                      <Bot size={16} />
                    </div>
                  )}
                  <div className="flex flex-col gap-1 max-w-[85%]">
                    <div className={`p-3 rounded-2xl text-xs leading-relaxed ${
                      msg.role === 'user' 
                        ? 'bg-[#f0f4f8] text-[#1f1f1f] rounded-tr-none' 
                        : 'bg-white border border-[#e1e5ea] text-[#1f1f1f] rounded-tl-none shadow-sm'
                    }`}>
                      {msg.text}
                      
                      {msg.diagram && (
                        <Mermaid chart={msg.diagram} />
                      )}

                      {msg.quiz && (
                        <div className="mt-4 space-y-6">
                          {msg.quiz.map((q, qIdx) => {
                            const selectedIdx = msg.selectedAnswers?.[qIdx] ?? -1;
                            const isCorrect = selectedIdx === q.correctAnswerIndex;
                            const isAnswered = selectedIdx !== -1;

                            return (
                              <div key={qIdx} className="p-3 bg-[#f8f9fa] rounded-xl border border-[#e1e5ea]">
                                <p className="font-medium mb-3 text-[#1f1f1f]">{qIdx + 1}. {q.question}</p>
                                <div className="space-y-2">
                                  {q.options.map((opt, oIdx) => {
                                    let btnClass = "w-full text-left p-2 rounded-lg text-[11px] border transition-all ";
                                    if (isAnswered) {
                                      if (oIdx === q.correctAnswerIndex) {
                                        btnClass += "bg-green-100 border-green-500 text-green-800 font-medium";
                                      } else if (oIdx === selectedIdx) {
                                        btnClass += "bg-red-100 border-red-500 text-red-800";
                                      } else {
                                        btnClass += "bg-white border-[#e1e5ea] opacity-50";
                                      }
                                    } else {
                                      btnClass += "bg-white border-[#e1e5ea] hover:bg-[#f0f4f8] hover:border-[#0b57d0]";
                                    }

                                    return (
                                      <button
                                        key={oIdx}
                                        disabled={isAnswered}
                                        onClick={() => handleSelectQuizOption(i, qIdx, oIdx)}
                                        className={btnClass}
                                      >
                                        {opt}
                                      </button>
                                    );
                                  })}
                                </div>
                                {isAnswered && (
                                  <motion.div 
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: 'auto', opacity: 1 }}
                                    className="mt-3 p-2 bg-white rounded-lg border border-[#e1e5ea] text-[10px]"
                                  >
                                    <p className={`font-bold mb-1 ${isCorrect ? 'text-green-600' : 'text-red-600'}`}>
                                      {isCorrect ? 'Correct!' : 'Not quite.'}
                                    </p>
                                    <p className="text-[#444746]">{q.explanation}</p>
                                  </motion.div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    {msg.role === 'model' && i > 0 && (
                      <div className="flex items-center gap-1 px-2 py-0.5 bg-green-50 text-green-700 text-[9px] font-medium rounded-full border border-green-100 w-fit">
                        <span>✅ Answered from uploaded notes</span>
                      </div>
                    )}
                  </div>
                  {msg.role === 'user' && (
                    <div className="w-7 h-7 rounded-full bg-[#004a77] flex items-center justify-center text-white shrink-0">
                      <User size={16} />
                    </div>
                  )}
                </div>
              ))}
              {isGenerating && (
                <div className="flex gap-3 justify-start">
                  <div className="w-7 h-7 rounded-full bg-[#6b4fa0] flex items-center justify-center text-white shrink-0">
                    <Bot size={16} />
                  </div>
                  <div className="p-3 rounded-2xl bg-white border border-[#e1e5ea] flex items-center gap-2">
                    <Loader2 size={14} className="animate-spin text-[#6b4fa0]" />
                    <span className="text-[10px] text-[#444746]">Thinking...</span>
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>
          </div>

          <div className="p-4 border-t border-[#e1e5ea] space-y-3">
            <div className="flex flex-wrap gap-2">
              <button 
                onClick={handleCheckUnderstanding}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#c4c7c5] hover:bg-[#f8f9fa] rounded-full text-[11px] font-medium text-[#444746] transition-colors shadow-sm"
              >
                <StickyNote size={14} className="text-[#0b57d0]" />
                Check My Understanding
              </button>
              <button 
                onClick={handleAskMeAQuestion}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#c4c7c5] hover:bg-[#f8f9fa] rounded-full text-[11px] font-medium text-[#444746] transition-colors shadow-sm"
              >
                <HelpCircle size={14} className="text-[#0b57d0]" />
                Ask Me a Question
              </button>
              <button 
                onClick={handleVisualizeConcept}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#c4c7c5] hover:bg-[#f8f9fa] rounded-full text-[11px] font-medium text-[#444746] transition-colors shadow-sm"
              >
                <Network size={14} className="text-[#0b57d0]" />
                Visualize Concept
              </button>
            </div>

            <div className="relative">
              <div className="flex items-center gap-2 p-3 rounded-2xl border border-[#c4c7c5] focus-within:border-[#0b57d0] focus-within:ring-1 focus-within:ring-[#0b57d0] transition-all">
                <input 
                  type="text" 
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                  placeholder="Ask about your sources..." 
                  className="flex-1 bg-transparent border-none outline-none text-sm"
                />
                <button 
                  onClick={() => handleSendMessage()}
                  disabled={!inputValue.trim() || isGenerating}
                  className="p-1.5 rounded-full bg-[#f0f4f8] text-[#444746] hover:bg-[#e1e5ea] transition-colors disabled:opacity-30"
                >
                  <ArrowRight size={18} />
                </button>
              </div>
            </div>
          </div>
        </section>

      </main>
    </div>
  );
}
