from langgraph.graph import END, StateGraph
from pydantic import BaseModel


class State(BaseModel):
    message: str
    response: str = ""
    is_question: bool = False


def classify(state: State) -> dict:
    return {"is_question": state.message.endswith("?")}


def handle_question(state: State) -> dict:
    return {"response": f"You asked: '{state.message}' — great question!"}


def handle_statement(state: State) -> dict:
    return {"response": f"You said: '{state.message}' — noted."}


def route(state: State) -> str:
    return "handle_question" if state.is_question else "handle_statement"


builder = StateGraph(State)
builder.add_node("classify", classify)
builder.add_node("handle_question", handle_question)
builder.add_node("handle_statement", handle_statement)

builder.set_entry_point("classify")
builder.add_conditional_edges("classify", route)
builder.add_edge("handle_question", END)
builder.add_edge("handle_statement", END)

graph = builder.compile()

print(graph.invoke(State(message="What is LangGraph?")))
print(graph.invoke(State(message="LangGraph is cool")))
