from langchain_anthropic import ChatAnthropic
from langgraph.graph import END, StateGraph
from pydantic import BaseModel

llm = ChatAnthropic(model="claude-haiku-4-5-20251001")


class State(BaseModel):
    messages: list = []  # LangGraph convention: store full message history here


def call_llm(state: State) -> dict:
    response = llm.invoke(state.messages)
    return {"messages": state.messages + [response]}


builder = StateGraph(State)
builder.add_node("call_llm", call_llm)
builder.set_entry_point("call_llm")
builder.add_edge("call_llm", END)
graph = builder.compile()

result = graph.invoke({"messages": [("human", "What is 2 + 2?")]})

# The last message is the AI response
print(result)
print(result["messages"][-1].content)
