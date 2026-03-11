from langgraph.graph import END, StateGraph
from pydantic import BaseModel


# 1. Define state
class State(BaseModel):
    message: str
    response: str
    lol: str


# 2. Define a node — just a function that takes state and returns a partial update
def my_node(state: State) -> dict:
    print(f"Got message: {state.message}")
    return {"response": f"Processed: {state.message}", "lol": "hi"}


# 3. Build the graph
builder = StateGraph(State)
builder.add_node("my_node", my_node)
builder.set_entry_point("my_node")
builder.add_edge("my_node", END)
graph = builder.compile()

# 4. Run it
result = graph.invoke(State(message="hello", response="", lol=""))
print(result)
