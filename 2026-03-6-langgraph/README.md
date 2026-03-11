# LangGraph — Learning Session Notes

A hands-on overview of LangGraph covering core concepts, patterns, and a full reusable agent implementation.

---

## What is LangGraph?

**LangChain** is a library of components for working with LLMs — message types, chat model integrations, prompt templates, output parsers, etc. It's a toolkit.

**LangGraph** is built on top of LangChain and adds a **graph execution engine** — the machinery for building stateful, multi-step agents with cycles, branching, persistence, and human-in-the-loop support.

In practice:
- You use **LangChain** for the building blocks (LLM calls, message formatting)
- You use **LangGraph** for orchestrating those blocks into an agent loop

---

## Core Concepts

### The Three Primitives

| Primitive | Description |
|-----------|-------------|
| **State** | A Pydantic `BaseModel` (or `TypedDict`) that flows through the graph. Every node reads from it and writes back to it. |
| **Nodes** | Plain Python functions that take `state` and return a `dict` of partial updates. |
| **Edges** | Define what runs next — either fixed (`A → B always`) or conditional (`A → B or C depending on output`). |

### Why Graphs for Agents?

A basic LLM call is linear: `input → LLM → output`. Agents need **cycles** — call LLM, maybe call a tool, feed the result back, repeat. LangGraph's graph structure makes cycles explicit and controllable.

---

## State

### Using Pydantic BaseModel

```python
from pydantic import BaseModel

class State(BaseModel):
    message: str
    response: str = ""
    is_question: bool = False
```

- Nodes return **dicts**, not model instances — LangGraph merges them back into state
- Pydantic gives you validation, defaults, and type safety for free
- Fields with defaults don't need to be passed at invocation time

### The `add_messages` Reducer

For message history, a plain `list` in state has a problem: LangGraph's default merge behavior is **overwrite**. Two nodes updating the same list field = the last one wins.

`add_messages` is a reducer that changes the merge behavior to **append**:

```python
from typing import Annotated
from pydantic import BaseModel, Field
from langgraph.graph.message import add_messages

class State(BaseModel):
    messages: Annotated[list, add_messages] = Field(default_factory=list)
```

With this, nodes only need to return the **new messages** — LangGraph handles appending them to history automatically.

---

## Building a Graph

```python
from langgraph.graph import StateGraph, END

builder = StateGraph(State)

# Add nodes
builder.add_node("node_a", my_function)
builder.add_node("node_b", another_function)

# Set entry point
builder.set_entry_point("node_a")

# Fixed edge
builder.add_edge("node_b", END)

# Conditional edge — route() returns the name of the next node
builder.add_conditional_edges("node_a", route)

graph = builder.compile()
result = graph.invoke({"message": "hello"})
```

### Conditional Routing

```python
def route(state: State) -> str:
    if state.is_question:
        return "handle_question"
    return "handle_statement"
```

The routing function receives state and returns a **string** — the name of the next node (or `END`). This is the same mechanism that powers the agent tool-calling loop.

---

## Connecting an LLM

```python
from langchain_anthropic import ChatAnthropic

llm = ChatAnthropic(model="claude-haiku-4-5-20251001")

def call_llm(state: State) -> dict:
    response = llm.invoke(state.messages)
    return {"messages": [response]}  # add_messages handles appending
```

Message shorthand:
```python
("human", "Hello")   # → HumanMessage
("ai", "Hi!")        # → AIMessage
("system", "...")    # → SystemMessage
```

These are equivalent to importing and instantiating `HumanMessage`, `AIMessage`, etc. from `langchain_core.messages`. The explicit classes carry more metadata (tool calls, IDs, response metadata) and are preferred in complex graphs.

---

## Tool Calling

### How It Works

The LLM **does not execute tools directly**. When it decides to use a tool, it returns an `AIMessage` with a `tool_calls` field — a JSON description of what it wants to call. Your tools node is the bridge that actually executes the function and returns the result.

```
Human message
    ↓
LLM: "I want to call multiply(a=6, b=7)"   ← AIMessage with tool_calls
    ↓
Tools node: actually runs multiply(6, 7) → 42
    ↓
LLM: "6 multiplied by 7 is 42"             ← final answer
```

### Defining and Binding Tools

```python
from langchain_core.tools import tool

@tool
def multiply(a: int, b: int) -> int:
    """Multiply two numbers."""
    return a * b

llm_with_tools = llm.bind_tools([multiply])
```

The docstring matters — it's what the LLM sees when deciding whether to use the tool.

### The Tools Node

```python
from langchain_core.messages import ToolMessage

# Scalable dispatch pattern
tools = [multiply, get_capital]
tool_map = {t.name: t for t in tools}

def run_tools(state: State) -> dict:
    last_message = state.messages[-1]
    results = []
    for tool_call in last_message.tool_calls:
        result = tool_map[tool_call["name"]].invoke(tool_call["args"])
        results.append(ToolMessage(
            content=str(result),
            tool_call_id=tool_call["id"]  # must match the original tool_call id
        ))
    return {"messages": results}
```

### The Agent Loop

```python
def should_continue(state: State) -> str:
    # Safe to check [-1] because this only runs after call_llm
    if state.messages[-1].tool_calls:
        return "run_tools"
    return END

builder.add_conditional_edges("call_llm", should_continue)
builder.add_edge("run_tools", "call_llm")  # ← this creates the cycle
```

### Parallel Tool Calls

Claude will batch independent tool calls into a single `AIMessage` when questions are unrelated. Your tools node handles this automatically by looping over `last_message.tool_calls`. When multiple tools fire, `call_llm` is only invoked twice total: once to get all tool calls, once to synthesize the final answer.

Note: when the LLM is making tool calls, `AIMessage.content` is a **list** of tool use blocks, not a string. It becomes a plain string only on the final answer turn.

---

## Persistence

By default, every `graph.invoke()` is stateless — the graph runs and forgets everything. A **checkpointer** saves state between invocations.

```python
from langgraph.checkpoint.memory import MemorySaver

memory = MemorySaver()
graph = builder.compile(checkpointer=memory)

# thread_id ties invocations together
config = {"configurable": {"thread_id": "thread-1"}}

graph.invoke({"messages": [("human", "My name is Ward.")]}, config=config)
graph.invoke({"messages": [("human", "What is my name?")]}, config=config)
# → Claude remembers "Ward" from the first invocation
```

- Same `thread_id` = LangGraph loads the previous checkpoint and appends to it
- Different `thread_id` = fresh conversation with no memory
- `MemorySaver` is in-process only — dies when the program exits

### Production Checkpointers

```python
# SQLite — survives restarts
from langgraph.checkpoint.sqlite import SqliteSaver
memory = SqliteSaver.from_conn_string("checkpoints.db")

# Postgres — for production scale
# from langgraph.checkpoint.postgres import PostgresSaver
```

Same API as `MemorySaver` — just swap the import.

---

## Human-in-the-Loop

Pause the graph before a node executes, inspect the pending action, then resume or abandon.

```python
graph = builder.compile(
    checkpointer=memory,
    interrupt_before=["run_tools"]  # pause before every tool execution
)

config = {"configurable": {"thread_id": "some-thread"}}

# First invoke — pauses before run_tools
result = graph.invoke({"messages": [("human", "What is 6 * 7?")]}, config=config)

# Inspect pending tool calls
print(result["messages"][-1].tool_calls)

# Resume — pass None to continue without new input
result = graph.invoke(None, config=config)
```

The graph state is saved at the interruption point in the checkpointer. `invoke(None, config=config)` resumes from exactly where it paused. If you never call `invoke` again, the suspended state remains in the checkpointer indefinitely.

---

## Full Reusable Agent

```python
from typing import Annotated
from uuid import uuid4

from langchain_anthropic import ChatAnthropic
from langchain_core.messages import SystemMessage, ToolMessage
from langchain_core.tools import tool
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, StateGraph
from langgraph.graph.message import add_messages
from pydantic import BaseModel, Field


class State(BaseModel):
    messages: Annotated[list, add_messages] = Field(default_factory=list)


class Agent:
    def __init__(self, tools: list, system_prompt: str = "", human_in_the_loop: bool = False):
        self.tool_map = {t.name: t for t in tools}
        self.system_prompt = system_prompt

        llm = ChatAnthropic(model="claude-haiku-4-5-20251001")
        self.llm = llm.bind_tools(tools)

        memory = MemorySaver()
        interrupt_before = ["run_tools"] if human_in_the_loop else []
        self.graph = self._build().compile(
            checkpointer=memory,
            interrupt_before=interrupt_before,
        )

    def _build(self) -> StateGraph:
        builder = StateGraph(State)
        builder.add_node("call_llm", self._call_llm)
        builder.add_node("run_tools", self._run_tools)
        builder.set_entry_point("call_llm")
        builder.add_conditional_edges("call_llm", self._should_continue)
        builder.add_edge("run_tools", "call_llm")
        return builder

    def _call_llm(self, state: State) -> dict:
        messages = state.messages
        if self.system_prompt:
            messages = [SystemMessage(content=self.system_prompt)] + messages
        return {"messages": [self.llm.invoke(messages)]}

    def _run_tools(self, state: State) -> dict:
        last_message = state.messages[-1]
        results = []
        for tool_call in last_message.tool_calls:
            result = self.tool_map[tool_call["name"]].invoke(tool_call["args"])
            results.append(ToolMessage(
                content=str(result),
                tool_call_id=tool_call["id"]
            ))
        return {"messages": results}

    def _should_continue(self, state: State) -> str:
        if state.messages[-1].tool_calls:
            return "run_tools"
        return END

    def chat(self, message: str, thread_id: str) -> str:
        config = {"configurable": {"thread_id": thread_id}}
        result = self.graph.invoke({"messages": [("human", message)]}, config=config)
        return result["messages"][-1].content

    def resume(self, thread_id: str) -> str:
        config = {"configurable": {"thread_id": thread_id}}
        result = self.graph.invoke(None, config=config)
        return result["messages"][-1].content


# --- Usage ---
@tool
def multiply(a: int, b: int) -> int:
    """Multiply two numbers."""
    return a * b

@tool
def get_capital(country: str) -> str:
    """Get the capital of a country."""
    capitals = {"France": "Paris", "Spain": "Madrid", "Italy": "Rome"}
    return capitals.get(country, "Unknown")


agent = Agent(
    tools=[multiply, get_capital],
    system_prompt="You are a helpful assistant. Use tools when appropriate.",
)

thread = str(uuid4())
print(agent.chat("My name is Ward.", thread))
print(agent.chat("What is 6 multiplied by 7?", thread))
print(agent.chat("What is my name?", thread))
```

### Design Notes

- The system prompt is injected **fresh on every LLM call** rather than stored in state. This is the standard pattern — system prompts often contain dynamic content you want to update without rewriting conversation history.
- `tool_map` uses a dict for O(1) dispatch — avoids `if/elif` chains that don't scale.
- `human_in_the_loop=True` adds `interrupt_before=["run_tools"]` at compile time.

---

## LangGraph Studio

A visual debugger that connects to your locally running graph.

**Setup:**

```bash
pip install langgraph-cli
```

**`langgraph.json`** (in project root):
```json
{
  "dependencies": ["."],
  "graphs": {
    "agent": "./agent.py:graph"
  },
  "env": ".env"
}
```

**`.env`:**
```
ANTHROPIC_API_KEY=your_key
LANGSMITH_API_KEY=your_key
```

**Start dev server:**
```bash
langgraph dev
```

The web UI lets you visualize the graph, run inputs, step through nodes, inspect state at each step, add interrupts on any node, and fork threads to test alternative execution paths. Requires a free LangSmith account at smith.langchain.com.

---

## What's Next

- **Subgraphs** — nest graphs inside graphs for multi-agent systems
- **Streaming** — stream tokens back as the LLM generates instead of waiting for the full response
- **Bare-metal Anthropic API** — rebuild this agent loop using only the Anthropic SDK, no framework, to understand what LangGraph is abstracting
