from uuid import uuid4
import json
from typing import Annotated

from langchain_anthropic import ChatAnthropic
from langchain_core.messages import ToolMessage
from langchain_core.tools import tool
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, StateGraph
from langgraph.graph.message import add_messages
from pydantic import BaseModel, Field


# 1. Define a tool
@tool
def multiply(a: int, b: int) -> int:
    """Multiply two numbers."""
    print(f"Multiply tool called with: a={a}, b={b}")
    return a * b


@tool
def get_capital(country: str) -> str:
    """Get the capital of a country."""
    capitals = {
        "France": "Paris",
        "Spain": "Madrid",
        "Italy": "Rome",
    }
    print(f"Get capital tool called with: country={country}")
    return capitals.get(country, "Unknown")


@tool
def add(a: int, b: int) -> int:
    """Add two numbers."""
    print(f"Add tool called with: a={a}, b={b}")
    return a + b


# 2. Bind the tool to the LLM
llm = ChatAnthropic(model="claude-haiku-4-5-20251001")
llm_with_tools = llm.bind_tools([multiply, get_capital, add])


class State(BaseModel):
    messages: Annotated[list, add_messages] = Field(default_factory=list)


# 3. LLM node
def call_llm(state: State) -> dict:
    print(f"LLM called with messages: {json.dumps([msg.content for msg in state.messages], indent=2)}")
    response = llm_with_tools.invoke(state.messages)
    print(f"LLM response: {json.dumps(response.content, indent=2)}")
    return {"messages": [response]}


# 4. Tool execution node
def run_tools(state: State) -> dict:
    print(f"Running tools for message: {state.messages[-1].content}")
    last_message = state.messages[-1]
    results = []
    for tool_call in last_message.tool_calls:
        if tool_call["name"] == "multiply":
            result = multiply.invoke(tool_call["args"])
        elif tool_call["name"] == "get_capital":
            result = get_capital.invoke(tool_call["args"])
        elif tool_call["name"] == "add":
            result = add.invoke(tool_call["args"])
        print(f"Tool result: {json.dumps(result, indent=2)}")
        results.append(ToolMessage(content=str(result), tool_call_id=tool_call["id"]))
    return {"messages": results}


# 5. Routing function
def should_continue(state: State) -> str:
    print(f"Routing decision based on message: {state.messages[-1]}")
    last_message = state.messages[-1]
    if last_message.tool_calls:
        return "run_tools"
    return END


# 6. Build the graph
builder = StateGraph(State)
builder.add_node("call_llm", call_llm)
builder.add_node("run_tools", run_tools)

builder.set_entry_point("call_llm")
builder.add_conditional_edges("call_llm", should_continue)
builder.add_edge("run_tools", "call_llm")  # loop back after tool use

memory = MemorySaver()

graph = builder.compile(
    checkpointer=memory,
    interrupt_before=["run_tools"],  # pause before executing any tool
)


# A thread_id ties invocations together — same id = same conversation
config = {"configurable": {"thread_id": str(uuid4())}}


# First invocation
# This will give an exception
# result = graph.invoke({"messages": [("human", "What is 6 multiplied by 7?")]}, config=config)
# This should work
result = graph.invoke({"messages": [("human", "What is 6 plus 7?")]}, config=config)
print(result["messages"][-1].content)


# Graph is paused — show the pending tool call
last = result["messages"][-1]
print("Pending tool calls:", last.tool_calls)

# Simulate human approval — just resume with None to continue
# print("\nApproving tool call...\n")
# result = graph.invoke(None, config=config)  # None = no new input, just resume
# print(result["messages"][-1].content)

if last.tool_calls:
    for tool_call in last.tool_calls:
        if tool_call["name"] == "multiply":
            raise Exception("Forbidden to try to multiply things!")

    # Simulate human approval — just resume with None to continue
    print("\nApproving tool call...\n")
    result = graph.invoke(None, config=config)  # None = no new input, just resume
    print(result["messages"][-1].content)
