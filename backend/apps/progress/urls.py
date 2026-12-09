from django.urls import path

from .views import (
    DashboardStatsView,
    MonthlyCalendarView,
    TopicCompletionDetailView,
    TopicCompletionListCreateView,
)

app_name = 'progress'

urlpatterns = [
    path(
        'progress/completions/',
        TopicCompletionListCreateView.as_view(),
        name='completion-list-create',
    ),
    path(
        'progress/completions/<int:pk>/',
        TopicCompletionDetailView.as_view(),
        name='completion-detail',
    ),
    path(
        'progress/calendar/',
        MonthlyCalendarView.as_view(),
        name='calendar',
    ),
    path(
        'progress/dashboard/',
        DashboardStatsView.as_view(),
        name='dashboard',
    ),
]
