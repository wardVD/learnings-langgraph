import { useState } from "react";

const concepts = [
  {
    id: "langgraph",
    label: "LangGraph",
    status: "complete",
    completedDate: "2026-03-06",
    dir: "2026-03-6-langgraph",
    color: "#22d3ee",
    sections: [
      {
        title: "Core Primitives",
        items: [
          { name: "StateGraph", desc: "The graph builder. Holds nodes, edges, and the compiled runnable." },
          { name: "State (Pydantic BaseModel)", desc: "Flows through every node. Nodes return dicts; LangGraph merges them back." },
          { name: "Nodes", desc: "Plain Python functions: (state) → dict of partial updates." },
          { name: "Edges", desc: "Fixed (A → B always) or conditional (A → B or C based on output)." },
        ],
      },
      {
        title: "State & Messages",
        items: [
          { name: "add_messages reducer", desc: "Changes list merge from overwrite → append. Essential for message history." },
          { name: "Annotated[list, add_messages]", desc: "Attach the reducer to any list field in state." },
          { name: "Message shorthand", desc: '("human", "...") tuples expand to HumanMessage, AIMessage, etc.' },
        ],
      },
      {
        title: "Tool Calling Loop",
        items: [
          { name: "LLM returns intent, not execution", desc: "AIMessage.tool_calls is JSON describing what to call — your node runs it." },
          { name: "bind_tools()", desc: "Registers tools with the LLM so it knows they exist." },
          { name: "tool_map dispatch", desc: "Dict of {name: tool} for O(1) lookup. Scales without if/elif chains." },
          { name: "ToolMessage", desc: "Wraps tool output. tool_call_id must match the original call." },
          { name: "should_continue", desc: "Checks messages[-1].tool_calls → routes to run_tools or END." },
          { name: "Parallel tool calls", desc: "Claude batches independent calls into one AIMessage automatically." },
        ],
      },
      {
        title: "Persistence & HIL",
        items: [
          { name: "MemorySaver", desc: "In-process checkpointer. thread_id ties invocations together." },
          { name: "SqliteSaver / PostgresSaver", desc: "Drop-in replacements for production persistence." },
          { name: "interrupt_before", desc: "Pauses graph before a node. Resume with graph.invoke(None, config)." },
        ],
      },
      {
        title: "Agent Class Pattern",
        items: [
          { name: "System prompt injected per call", desc: "Not stored in state — keeps it dynamic without rewriting history." },
          { name: "human_in_the_loop flag", desc: "Toggles interrupt_before at compile time." },
          { name: "chat() / resume()", desc: "Clean public API: send a message or resume a paused thread." },
        ],
      },
    ],
    snippets: [
      {
        label: "State with add_messages",
        code: `from typing import Annotated
from pydantic import BaseModel, Field
from langgraph.graph.message import add_messages

class State(BaseModel):
    messages: Annotated[list, add_messages] = Field(default_factory=list)`,
      },
      {
        label: "Tool definition & binding",
        code: `from langchain_core.tools import tool

@tool
def multiply(a: int, b: int) -> int:
    """Multiply two numbers."""
    return a * b

llm_with_tools = llm.bind_tools([multiply])`,
      },
      {
        label: "Agent loop edges",
        code: `def should_continue(state: State) -> str:
    if state.messages[-1].tool_calls:
        return "run_tools"
    return END

builder.add_conditional_edges("call_llm", should_continue)
builder.add_edge("run_tools", "call_llm")  # cycle`,
      },
      {
        label: "Persistence",
        code: `from langgraph.checkpoint.memory import MemorySaver

memory = MemorySaver()
graph = builder.compile(checkpointer=memory)
config = {"configurable": {"thread_id": "thread-1"}}
graph.invoke({"messages": [("human", "My name is Ward.")]}, config=config)`,
      },
    ],
  },
  {
    id: "bare-metal",
    label: "Bare-Metal Anthropic API",
    status: "upcoming",
    color: "#f59e0b",
    sections: [
      {
        title: "What You'll Build",
        items: [
          { name: "Manual tool-calling loop", desc: "Replicate LangGraph's agent loop using only the Anthropic SDK." },
          { name: "Message history management", desc: "Manually append messages — no add_messages reducer." },
          { name: "Tool dispatch from scratch", desc: "Parse tool_use blocks from the response and route to handlers." },
          { name: "Stop condition logic", desc: "Check stop_reason == 'tool_use' to decide whether to loop." },
        ],
      },
      {
        title: "Key API Concepts",
        items: [
          { name: "anthropic.messages.create()", desc: "Core completion endpoint. Returns a Message object." },
          { name: "tools parameter", desc: "Pass tool schemas as dicts with name, description, input_schema." },
          { name: "stop_reason", desc: "'end_turn' = final answer. 'tool_use' = execute tools and loop." },
          { name: "content blocks", desc: "Response content is a list: TextBlock, ToolUseBlock, etc." },
          { name: "ToolResultBlockParam", desc: "Wrap tool output to feed back into the next messages call." },
        ],
      },
      {
        title: "What LangGraph Was Abstracting",
        items: [
          { name: "The while loop", desc: "LangGraph's graph cycle is literally a while stop_reason == 'tool_use' loop." },
          { name: "Message accumulation", desc: "add_messages is list.append() under the hood." },
          { name: "Tool routing", desc: "tool_map dispatch is what LangGraph's run_tools node does." },
          { name: "State persistence", desc: "Checkpointers serialize your message list between calls." },
        ],
      },
    ],
    snippets: [
      {
        label: "Basic API call",
        code: `import anthropic

client = anthropic.Anthropic()

response = client.messages.create(
    model="claude-haiku-4-5-20251001",
    max_tokens=1024,
    messages=[{"role": "user", "content": "Hello"}]
)
print(response.content[0].text)`,
      },
      {
        label: "Tool-calling loop skeleton",
        code: `messages = [{"role": "user", "content": user_input}]

while True:
    response = client.messages.create(
        model="claude-haiku-4-5-20251001",
        max_tokens=1024,
        tools=tool_schemas,
        messages=messages,
    )
    messages.append({"role": "assistant", "content": response.content})

    if response.stop_reason != "tool_use":
        break

    tool_results = run_tools(response.content)
    messages.append({"role": "user", "content": tool_results})`,
      },
    ],
  },
  {
    id: "mcp-server",
    label: "MCP Server",
    status: "planned",
    color: "#34d399",
    sections: [
      {
        title: "What is MCP",
        items: [
          { name: "Model Context Protocol", desc: "Open standard for connecting LLMs to external tools and data sources, across any host or framework." },
          { name: "MCP Server", desc: "Exposes tools, resources, and prompts over a standardized interface. Runs as a subprocess or HTTP service." },
          { name: "MCP Client", desc: "The LLM app that connects to and calls MCP servers. LangGraph, Claude Desktop, and others act as clients." },
          { name: "Transport layers", desc: "stdio (subprocess pipes) or SSE (HTTP streaming). Same protocol, different pipes." },
        ],
      },
      {
        title: "Core Primitives",
        items: [
          { name: "Tools", desc: "Functions the LLM can call — same concept as LangChain @tool, but cross-framework and cross-host." },
          { name: "Resources", desc: "Read-only data the LLM can access: files, database rows, API responses." },
          { name: "Prompts", desc: "Reusable prompt templates exposed by the server for consistent LLM interactions." },
          { name: "list_tools / call_tool", desc: "The two core endpoints every MCP client uses to discover and invoke server tools." },
        ],
      },
      {
        title: "Building a Server",
        items: [
          { name: "FastMCP", desc: "High-level Python wrapper. Handles JSON schema generation from type hints automatically." },
          { name: "@mcp.tool()", desc: "Decorator to expose a Python function as an MCP tool — mirrors @tool from LangChain." },
          { name: "mcp.run()", desc: "Starts the server. Defaults to stdio transport; pass transport='sse' for HTTP." },
          { name: "Type hints → schema", desc: "FastMCP infers input_schema from Python type annotations. No manual schema writing." },
        ],
      },
      {
        title: "Connecting to LangGraph",
        items: [
          { name: "MultiServerMCPClient", desc: "LangChain adapter that manages connections to one or more MCP servers." },
          { name: "client.get_tools()", desc: "Fetches all tools from connected MCP servers as LangChain Tool objects." },
          { name: "Plugs into bind_tools()", desc: "MCP tools drop straight into the existing agent loop — no changes to graph structure." },
          { name: "Write once, use anywhere", desc: "An MCP server can be used by Claude Desktop, LangGraph, or any other MCP-compatible host." },
        ],
      },
    ],
    snippets: [
      {
        label: "Minimal MCP server (FastMCP)",
        code: `from mcp.server.fastmcp import FastMCP

mcp = FastMCP("my-server")

@mcp.tool()
def add(a: int, b: int) -> int:
    """Add two numbers."""
    return a + b

if __name__ == "__main__":
    mcp.run()  # stdio transport by default`,
      },
      {
        label: "Connect MCP server to LangGraph",
        code: `from langchain_mcp_adapters.client import MultiServerMCPClient
from langgraph.prebuilt import create_react_agent

async with MultiServerMCPClient({
    "math": {
        "command": "python",
        "args": ["math_server.py"],
        "transport": "stdio",
    }
}) as client:
    tools = await client.get_tools()
    agent = create_react_agent(llm, tools)
    result = await agent.ainvoke(
        {"messages": [("human", "What is 3 + 5?")]}
    )`,
      },
    ],
  },
  {
    id: "subgraphs",
    label: "Subgraphs",
    status: "locked",
    color: "#f472b6",
    sections: [],
    snippets: [],
  },
  {
    id: "streaming",
    label: "Streaming",
    status: "locked",
    color: "#fb923c",
    sections: [],
    snippets: [],
  },
  {
    id: "mental-models",
    label: "Mental Models",
    status: "reference",
    color: "#a78bfa",
    sections: [
      {
        title: "Intent vs Execution",
        items: [
          { name: "LLM returns intent", desc: "The model never runs your code. It describes what it wants called." },
          { name: "You provide execution", desc: "Your tools node / loop actually invokes the function." },
          { name: "Why this matters", desc: "Lets you intercept, audit, approve, or reject tool calls before they run." },
        ],
      },
      {
        title: "Graph = Explicit Control Flow",
        items: [
          { name: "Linear calls can't loop", desc: "input → LLM → output has no path back. Agents need cycles." },
          { name: "Graphs make cycles safe", desc: "Entry points, conditional edges, and END give you guardrails." },
          { name: "Nodes are pure functions", desc: "Same state in → deterministic partial update out. Easy to test." },
        ],
      },
      {
        title: "State is the Single Source of Truth",
        items: [
          { name: "Everything flows through state", desc: "No hidden globals. Every node reads the same snapshot." },
          { name: "Reducers = controlled merges", desc: "add_messages prevents silent overwrites in concurrent updates." },
          { name: "Checkpointers = serialized state", desc: "Persistence is just snapshotting state between invocations." },
        ],
      },
    ],
    snippets: [],
  },
];

const statusConfig = {
  complete: { label: "Complete", bg: "bg-emerald-900/40", text: "text-emerald-400", border: "border-emerald-800" },
  upcoming: { label: "Up Next", bg: "bg-amber-900/30", text: "text-amber-400", border: "border-amber-800" },
  reference: { label: "Reference", bg: "bg-violet-900/30", text: "text-violet-400", border: "border-violet-800" },
  planned: { label: "Planned", bg: "bg-emerald-900/20", text: "text-emerald-500", border: "border-emerald-900" },
  locked: { label: "Coming Soon", bg: "bg-zinc-900/40", text: "text-zinc-500", border: "border-zinc-800" },
};

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <button
      onClick={handleCopy}
      style={{ fontFamily: "'IBM Plex Mono', monospace" }}
      className={`text-xs px-2 py-1 rounded transition-all duration-200 ${
        copied ? "text-emerald-400 bg-emerald-900/40" : "text-zinc-500 hover:text-zinc-300 bg-zinc-800/50"
      }`}
    >
      {copied ? "copied" : "copy"}
    </button>
  );
}

export default function App() {
  const [activeModule, setActiveModule] = useState("langgraph");
  const [activeSection, setActiveSection] = useState(0);
  const [activeTab, setActiveTab] = useState("concepts");
  const [expandedItem, setExpandedItem] = useState(null);
  const [upcomingOrder, setUpcomingOrder] = useState(
    concepts.filter((c) => c.status === "planned" || c.status === "locked").map((c) => c.id)
  );
  const [dragId, setDragId] = useState(null);

  const module = concepts.find((c) => c.id === activeModule);
  const section = module?.sections[activeSection];
  const sc = statusConfig[module?.status];

  return (
    <div
      style={{
        fontFamily: "'IBM Plex Sans', sans-serif",
        background: "#0a0a0f",
        minHeight: "100vh",
        color: "#e2e8f0",
      }}
    >
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@300;400;500;600&family=IBM+Plex+Sans+Condensed:wght@600;700&display=swap');
        ::-webkit-scrollbar { width: 4px; height: 4px; }
        ::-webkit-scrollbar-track { background: #0a0a0f; }
        ::-webkit-scrollbar-thumb { background: #27272a; border-radius: 2px; }
        .item-row { transition: all 0.15s ease; }
        .item-row:hover { background: rgba(255,255,255,0.03); }
        .module-btn { transition: all 0.2s ease; }
        .tab-btn { transition: all 0.15s ease; }
        .code-block { animation: fadeIn 0.2s ease; }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }
        .section-pill { transition: all 0.15s ease; cursor: pointer; }
        .section-pill:hover { opacity: 1 !important; }
      `}</style>

      {/* Header */}
      <div style={{ borderBottom: "1px solid #1c1c24" }} className="px-8 py-5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div
            style={{
              fontFamily: "'IBM Plex Sans Condensed', sans-serif",
              fontSize: "11px",
              letterSpacing: "0.2em",
              color: "#52525b",
            }}
          >
            LLM / AGENTIC SYSTEMS
          </div>
          <div style={{ width: 1, height: 14, background: "#27272a" }} />
          <div
            style={{
              fontFamily: "'IBM Plex Sans Condensed', sans-serif",
              fontSize: "15px",
              letterSpacing: "0.05em",
              color: "#e2e8f0",
              fontWeight: 700,
            }}
          >
            LEARNING MAP
          </div>
        </div>
        <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: "11px", color: "#3f3f46" }}>
          ward · 2026
        </div>
      </div>

      <div className="flex" style={{ minHeight: "calc(100vh - 57px)" }}>
        {/* Left sidebar — modules */}
        <div style={{ width: 220, borderRight: "1px solid #1c1c24", padding: "24px 0", flexShrink: 0 }}>
          <div
            style={{
              fontFamily: "'IBM Plex Mono', monospace",
              fontSize: "10px",
              letterSpacing: "0.15em",
              color: "#3f3f46",
              padding: "0 20px 12px",
            }}
          >
            MODULES
          </div>
          {concepts.filter((c) => c.status !== "planned" && c.status !== "locked").map((c) => {
            const s = statusConfig[c.status];
            const isActive = activeModule === c.id;
            return (
              <button
                key={c.id}
                className="module-btn w-full text-left px-5 py-3"
                style={{
                  borderLeft: isActive ? `2px solid ${c.color}` : "2px solid transparent",
                  background: isActive ? "rgba(255,255,255,0.03)" : "transparent",
                }}
                onClick={() => {
                  setActiveModule(c.id);
                  setActiveSection(0);
                  setActiveTab("concepts");
                  setExpandedItem(null);
                }}
              >
                <div
                  style={{
                    fontSize: "13px",
                    fontWeight: isActive ? 600 : 400,
                    color: isActive ? c.color : "#71717a",
                    marginBottom: 4,
                  }}
                >
                  {c.label}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 2 }}>
                  <span
                    style={{
                      fontFamily: "'IBM Plex Mono', monospace",
                      fontSize: "10px",
                      color: s.text.replace("text-", ""),
                    }}
                    className={s.text}
                  >
                    {s.label}
                  </span>
                  {c.completedDate && (
                    <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: "10px", color: "#3f3f46" }}>
                      · {c.completedDate}
                    </span>
                  )}
                </div>
                {c.dir && (
                  <a
                    href={`vscode://file/Users/ward/Learnings/${c.dir}`}
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      fontFamily: "'IBM Plex Mono', monospace",
                      fontSize: "10px",
                      color: "#3f3f46",
                      marginTop: 2,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      display: "block",
                      textDecoration: "none",
                    }}
                    onMouseEnter={(e) => (e.target.style.color = "#71717a")}
                    onMouseLeave={(e) => (e.target.style.color = "#3f3f46")}
                  >
                    ↗ /{c.dir}
                  </a>
                )}
              </button>
            );
          })}

          <div style={{ borderTop: "1px solid #1c1c24", margin: "16px 0 12px" }} />
          <div
            style={{
              fontFamily: "'IBM Plex Mono', monospace",
              fontSize: "10px",
              letterSpacing: "0.15em",
              color: "#3f3f46",
              padding: "0 20px 10px",
            }}
          >
            UPCOMING
          </div>
          {upcomingOrder.map((id) => {
            const c = concepts.find((x) => x.id === id);
            if (!c) return null;
            const isActive = activeModule === c.id;
            const isDragging = dragId === c.id;
            return (
              <button
                key={c.id}
                draggable
                onDragStart={() => setDragId(c.id)}
                onDragEnd={() => setDragId(null)}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragId && dragId !== c.id) {
                    setUpcomingOrder((prev) => {
                      const next = [...prev];
                      const from = next.indexOf(dragId);
                      const to = next.indexOf(c.id);
                      next.splice(from, 1);
                      next.splice(to, 0, dragId);
                      return next;
                    });
                  }
                }}
                className="module-btn w-full text-left px-5 py-2.5"
                style={{
                  borderLeft: isActive ? `2px solid ${c.color}` : "2px solid transparent",
                  background: isActive ? "rgba(255,255,255,0.03)" : "transparent",
                  opacity: isDragging ? 0.3 : isActive ? 1 : 0.5,
                  cursor: "grab",
                }}
                onClick={() => {
                  setActiveModule(c.id);
                  setActiveSection(0);
                  setActiveTab("concepts");
                  setExpandedItem(null);
                }}
              >
                <div style={{ fontSize: "12px", color: isActive ? c.color : "#71717a", display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ width: 5, height: 5, borderRadius: "50%", border: `1px solid ${isActive ? c.color : "#52525b"}`, flexShrink: 0 }} />
                  {c.label}
                </div>
              </button>
            );
          })}
        </div>

        {/* Main content */}
        <div className="flex-1 flex flex-col" style={{ minWidth: 0 }}>
          {/* Module header */}
          <div style={{ borderBottom: "1px solid #1c1c24", padding: "20px 32px" }}>
            <div className="flex items-center gap-3 mb-3">
              <h1
                style={{
                  fontFamily: "'IBM Plex Sans Condensed', sans-serif",
                  fontSize: "22px",
                  fontWeight: 700,
                  color: module?.color,
                  letterSpacing: "0.02em",
                }}
              >
                {module?.label}
              </h1>
              <span
                className={`text-xs px-2 py-0.5 rounded-full border ${sc?.bg} ${sc?.text} ${sc?.border}`}
                style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: "10px" }}
              >
                {sc?.label}
              </span>
            </div>

            {/* Tabs */}
            <div className="flex gap-1">
              {["concepts", ...(module?.snippets?.length ? ["snippets"] : [])].map((tab) => (
                <button
                  key={tab}
                  className="tab-btn px-3 py-1.5 rounded"
                  style={{
                    fontFamily: "'IBM Plex Mono', monospace",
                    fontSize: "11px",
                    background: activeTab === tab ? "rgba(255,255,255,0.06)" : "transparent",
                    color: activeTab === tab ? "#e2e8f0" : "#52525b",
                    letterSpacing: "0.05em",
                  }}
                  onClick={() => setActiveTab(tab)}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-1" style={{ minHeight: 0 }}>
            {module?.status === "locked" && (
              <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12, opacity: 0.4 }}>
                <div style={{ width: 32, height: 32, borderRadius: "50%", border: `1px solid ${module.color}`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <span style={{ color: module.color, fontSize: "16px", lineHeight: 1 }}>○</span>
                </div>
                <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: "12px", color: "#52525b", letterSpacing: "0.1em" }}>
                  COMING SOON
                </div>
              </div>
            )}
            {module?.status !== "locked" && activeTab === "concepts" && (
              <>
                {/* Section nav */}
                <div
                  style={{ width: 200, borderRight: "1px solid #1c1c24", padding: "20px 0", flexShrink: 0, overflowY: "auto" }}
                >
                  {module?.sections.map((s, i) => (
                    <div
                      key={i}
                      className="section-pill px-5 py-2.5"
                      style={{
                        borderLeft: activeSection === i ? `2px solid ${module.color}40` : "2px solid transparent",
                        background: activeSection === i ? "rgba(255,255,255,0.025)" : "transparent",
                        opacity: activeSection === i ? 1 : 0.5,
                      }}
                      onClick={() => { setActiveSection(i); setExpandedItem(null); }}
                    >
                      <div style={{ fontSize: "12px", color: activeSection === i ? "#e2e8f0" : "#71717a", fontWeight: activeSection === i ? 500 : 400 }}>
                        {s.title}
                      </div>
                      <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: "10px", color: "#3f3f46", marginTop: 2 }}>
                        {s.items.length} items
                      </div>
                    </div>
                  ))}
                </div>

                {/* Items */}
                <div style={{ flex: 1, padding: "24px 32px", overflowY: "auto" }}>
                  <div
                    style={{
                      fontFamily: "'IBM Plex Sans Condensed', sans-serif",
                      fontSize: "13px",
                      letterSpacing: "0.1em",
                      color: "#52525b",
                      marginBottom: 16,
                      textTransform: "uppercase",
                    }}
                  >
                    {section?.title}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    {section?.items.map((item, i) => (
                      <div
                        key={i}
                        className="item-row rounded-lg px-4 py-3 cursor-pointer"
                        style={{
                          border: expandedItem === i ? `1px solid ${module.color}30` : "1px solid transparent",
                          background: expandedItem === i ? `${module.color}08` : "transparent",
                        }}
                        onClick={() => setExpandedItem(expandedItem === i ? null : i)}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div
                              style={{
                                width: 6,
                                height: 6,
                                borderRadius: "50%",
                                background: expandedItem === i ? module.color : "#3f3f46",
                                flexShrink: 0,
                                transition: "background 0.15s",
                              }}
                            />
                            <span
                              style={{
                                fontFamily: "'IBM Plex Mono', monospace",
                                fontSize: "13px",
                                color: expandedItem === i ? module.color : "#a1a1aa",
                                fontWeight: 500,
                              }}
                            >
                              {item.name}
                            </span>
                          </div>
                          <span style={{ color: "#3f3f46", fontSize: "16px", lineHeight: 1 }}>
                            {expandedItem === i ? "−" : "+"}
                          </span>
                        </div>
                        {expandedItem === i && (
                          <div
                            style={{
                              fontSize: "13px",
                              color: "#71717a",
                              marginTop: 10,
                              paddingLeft: 18,
                              lineHeight: 1.6,
                              borderLeft: `1px solid ${module.color}30`,
                            }}
                          >
                            {item.desc}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {module?.status !== "locked" && activeTab === "snippets" && (
              <div style={{ flex: 1, padding: "24px 32px", overflowY: "auto" }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                  {module?.snippets.map((snip, i) => (
                    <div
                      key={i}
                      className="code-block rounded-lg overflow-hidden"
                      style={{ border: "1px solid #1c1c24" }}
                    >
                      <div
                        style={{
                          background: "#111118",
                          borderBottom: "1px solid #1c1c24",
                          padding: "10px 16px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}
                      >
                        <span
                          style={{
                            fontFamily: "'IBM Plex Mono', monospace",
                            fontSize: "11px",
                            color: module.color,
                            letterSpacing: "0.05em",
                          }}
                        >
                          {snip.label}
                        </span>
                        <CopyButton text={snip.code} />
                      </div>
                      <pre
                        style={{
                          fontFamily: "'IBM Plex Mono', monospace",
                          fontSize: "12px",
                          lineHeight: 1.7,
                          padding: "16px",
                          margin: 0,
                          background: "#0d0d14",
                          color: "#94a3b8",
                          overflowX: "auto",
                          whiteSpace: "pre",
                        }}
                      >
                        {snip.code}
                      </pre>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}