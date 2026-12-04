"""Shared checkpoint helpers; avoids circular imports."""
from fastapi import HTTPException

def graph_config(workflow_id):
    return {'configurable':{'thread_id':workflow_id}}

def graph_snapshot(graph,workflow_id):
    state=graph.get_state(graph_config(workflow_id))
    if not state.values:
        raise HTTPException(404,'Workflow not found')
    return {'workflow_id':workflow_id,'status':'waiting_for_approval' if state.interrupts else ('completed' if not state.next else 'running'), 'next_nodes':list(state.next),'interrupts':[i.value for i in state.interrupts],'state':state.values}
