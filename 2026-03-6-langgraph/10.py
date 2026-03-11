from typing import Annotated
from uuid import uuid4

from langchain_anthropic import ChatAnthropic
from langchain_core.messages import SystemMessage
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
        self.graph = self._build(interrupt_before).compile(
            checkpointer=memory,
            interrupt_before=interrupt_before,
        )

    def _build(self, interrupt_before: list) -> StateGraph:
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
            from langchain_core.messages import ToolMessage

            results.append(ToolMessage(content=str(result), tool_call_id=tool_call["id"]))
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
