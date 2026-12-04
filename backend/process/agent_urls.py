from django.urls import path

from .agent import (
    AgentCancelRunView,
    AgentCreateProcessView,
    AgentDiagnosisView,
    AgentLogsView,
    AgentPauseView,
    AgentTriggerRunView,
    AgentUnpauseView,
)

# Mounted at api/agent-processes/. Not under api/process/, whose routes take any id as a path segment.
urlpatterns = [
    path("", AgentCreateProcessView.as_view()),
    path("<str:dag_id>/diagnosis/", AgentDiagnosisView.as_view()),
    path("<str:dag_id>/logs/", AgentLogsView.as_view()),
    path("<str:dag_id>/runs/", AgentTriggerRunView.as_view()),
    path("<str:dag_id>/runs/<str:dag_run_id>/cancel/", AgentCancelRunView.as_view()),
    path("<str:dag_id>/pause/", AgentPauseView.as_view()),
    path("<str:dag_id>/unpause/", AgentUnpauseView.as_view()),
]
