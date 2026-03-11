from typing import Annotated

from langchain_anthropic import ChatAnthropic
from langgraph.graph import END, StateGraph
from langgraph.graph.message import add_messages
from pydantic import BaseModel, Field

llm = ChatAnthropic(model="claude-haiku-4-5-20251001")


class State(BaseModel):
    messages: Annotated[list, add_messages] = Field(default_factory=list)


def call_llm(state: State) -> dict:
    response = llm.invoke(state.messages)
    return {"messages": [response]}  # just return the new message, not the full list


builder = StateGraph(State)
builder.add_node("call_llm", call_llm)
builder.set_entry_point("call_llm")
builder.add_edge("call_llm", END)
graph = builder.compile()

result = graph.invoke({"messages": [("human", "What is 2 + 2?")]})
print(result["messages"][-1].content)
